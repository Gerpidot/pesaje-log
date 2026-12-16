'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bluetooth, BluetoothConnected, ChartNoAxesCombined, Check, ChevronRight, CircleHelp, History, Plus, Scale, Signal, Trash2, UserRound, X } from 'lucide-react'
import { UserProfileCard } from '@/components/user-profile'
import { WeightMetrics } from '@/components/weight-metrics'
import { loadAppData, saveAppData, type Entry, type UserProfile } from '@/lib/profile-storage'
type WeightCharacteristic = { value?: DataView; startNotifications: () => Promise<unknown>; addEventListener: (name: 'characteristicvaluechanged', listener: (event: Event) => void) => void; writeValueWithResponse?: (value: BufferSource) => Promise<void> }
type WeightService = { getCharacteristic: (uuid: string) => Promise<WeightCharacteristic> }
type WeightGattServer = { getPrimaryService: (uuid: string) => Promise<WeightService> }
type BluetoothDeviceLike = { name?: string | null; gatt?: { connect: () => Promise<WeightGattServer>; disconnect: () => void }; addEventListener: (name: 'gattserverdisconnected', listener: () => void) => void }
type BluetoothNavigator = Navigator & { bluetooth?: { requestDevice: (options: { acceptAllDevices: true; optionalServices: string[] }) => Promise<BluetoothDeviceLike> } }
type ParsedWeight = { weight: number; unit: 'kg' | 'lb' }
type WeightParser = (data: DataView) => ParsedWeight | null
type WeighingStep = 'idle' | 'wake' | 'step-off' | 'second' | 'reading'

const SENSUN_PROFILES = [
  { service: '0000fff0-0000-1000-8000-00805f9b34fb', measurement: '0000fff1-0000-1000-8000-00805f9b34fb', write: '0000fff2-0000-1000-8000-00805f9b34fb' },
  { service: '0000ffb0-0000-1000-8000-00805f9b34fb', measurement: '0000ffb2-0000-1000-8000-00805f9b34fb', write: '0000ffb2-0000-1000-8000-00805f9b34fb' },
]
const createSenssunCommand = (command: number, fields: number[]) => {
  const message = new Uint8Array(9)
  message[0] = 0xa5
  message[1] = command
  fields.forEach((field, index) => { message[index + 2] = field })
  for (let index = 1; index < 7; index += 1) message[7] = (message[7] + message[index]) & 0xff
  return message
}
const parseStandardWeight: WeightParser = (data) => {
  if (data.byteLength < 3) return null
  const flags = data.getUint8(0)
  const pounds = (flags & 1) === 1
  return { weight: data.getUint16(1, true) * (pounds ? 0.01 : 0.005), unit: pounds ? 'lb' : 'kg' }
}
const parseIfB2Weight: WeightParser = (data) => {
  if (data.byteLength < 12) return null
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  if (bytes[0] !== 0x10 || bytes[1] !== 0x00 || bytes[2] !== 0x00 || bytes[3] !== 0xc5) return null
  if (bytes[4] !== 0x1f || bytes[5] !== 0x03 || bytes[6] !== 0x82 || bytes[7] !== 0x00) return null
  const weight = ((bytes[10] << 8) | bytes[11]) / 10
  return weight > 0 && weight <= 1000 ? { weight, unit: 'kg' } : null
}

const parseSenssunWeight: WeightParser = (data) => {
  const ifB2Reading = parseIfB2Weight(data)
  if (ifB2Reading) return ifB2Reading
  if (data.byteLength < 7) return null
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  if (bytes[0] !== 0xff || bytes[1] !== 0xa5 || bytes[6] !== 0xaa) return null
  return { weight: ((bytes[2] << 8) | bytes[3]) / 10, unit: 'kg' }
}

const EMPTY_PROFILE: UserProfile = { id: '', name: '', heightCm: null, age: null, sex: 'unspecified', activityLevel: null, targetWeight: null, createdAt: '' }
const formatDate = (value: string) => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))

export function ScaleLog() {
  const [allEntries, setAllEntries] = useState<Entry[]>([])
  const [profiles, setProfiles] = useState<UserProfile[]>([])
  const [activeProfileId, setActiveProfileId] = useState('')
  const [weight, setWeight] = useState<number | null>(null)
  const [connected, setConnected] = useState(false)
  const [deviceName, setDeviceName] = useState('')
  const [unit, setUnit] = useState<'kg' | 'lb'>('kg')
  const [manualValue, setManualValue] = useState('')
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [activeView, setActiveView] = useState<'pesadas' | 'historial' | 'reportes' | 'perfiles'>('pesadas')
  const [notificationCount, setNotificationCount] = useState(0)
  const [lastPacketHex, setLastPacketHex] = useState('')
  const [packetHistory, setPacketHistory] = useState<string[]>([])
  const [weighingStep, setWeighingStep] = useState<WeighingStep>('idle')
  const weighingStepRef = useRef<WeighingStep>('idle')
  const deviceRef = useRef<BluetoothDeviceLike | null>(null)
  const updateWeighingStep = useCallback((step: WeighingStep) => {
    weighingStepRef.current = step
    setWeighingStep(step)
  }, [])

  useEffect(() => {
    try {
      const data = loadAppData()
      setAllEntries(data.entries)
      setProfiles(data.profiles)
      setActiveProfileId(data.activeProfileId)
    } catch {
      setMessage('No se pudo cargar o migrar la información de este dispositivo. Los datos originales se conservaron; recarga para reintentar.')
    }
    setReady(true)
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  }, [])

  const profile = profiles.find((item) => item.id === activeProfileId) ?? profiles[0] ?? EMPTY_PROFILE
  const entries = useMemo(() => allEntries.filter((entry) => entry.profileId === profile.id), [allEntries, profile.id])
  const latest = entries[0]
  const metricsWeightKg = connected && weight !== null
    ? unit === 'lb' ? weight * 0.45359237 : weight
    : latest ? latest.unit === 'lb' ? latest.weight * 0.45359237 : latest.weight : null

  const saveWeight = useCallback((value: number, source: Entry['source'], valueUnit: Entry['unit']) => {
    if (!Number.isFinite(value) || value <= 0 || value > 1000) return
    if (!ready || !profile.id) {
      setMessage('Espera a que termine de cargar el perfil activo antes de guardar una pesada.')
      return
    }
    const entry: Entry = { id: crypto.randomUUID(), weight: value, unit: valueUnit, createdAt: new Date().toISOString(), source, profileId: profile.id }
    const updatedEntries = [entry, ...allEntries]
    try {
      saveAppData({ profiles, entries: updatedEntries, activeProfileId })
      setAllEntries(updatedEntries)
      setMessage('Pesada guardada en este dispositivo.')
    } catch {
      setMessage('No se pudo guardar la pesada en este dispositivo.')
    }
  }, [allEntries, profile.id, ready])

  const saveCurrentWeight = () => {
    if (weight === null) return
    saveWeight(weight, 'Bluetooth', unit)
    if (!connected) updateWeighingStep('idle')
  }

  const copyPacketHistory = async () => {
    try {
      await navigator.clipboard.writeText(packetHistory.join('\n'))
      setMessage(`${packetHistory.length} avisos Bluetooth copiados. Pégalos aquí para identificar el formato.`)
    } catch {
      setMessage('No se pudo copiar la secuencia. Envía una captura de los paquetes recibidos.')
    }
  }

  const connectScale = async () => {

    setMessage('')
    setWeight(null)
    const bluetooth = (navigator as BluetoothNavigator).bluetooth
    if (!bluetooth) {
      setMessage('Este navegador no permite Bluetooth LE. Prueba Chrome en Android o registra la pesada manualmente.')
      return
    }
    try {
      const device = deviceRef.current?.gatt ? deviceRef.current : await bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['weight_scale', 'battery_service', ...SENSUN_PROFILES.map((profile) => profile.service)],
      })
      deviceRef.current = device
      const server = await device.gatt?.connect()
      if (!server) throw new Error('No se pudo conectar con la balanza.')
      let characteristic: WeightCharacteristic | undefined
      let writeCharacteristic: WeightCharacteristic | undefined
      let parseWeight: WeightParser = parseStandardWeight
      try {
        const service = await server.getPrimaryService('weight_scale')
        characteristic = await service.getCharacteristic('weight_measurement')
      } catch {
        for (const profile of SENSUN_PROFILES) {
          try {
            const service = await server.getPrimaryService(profile.service)
            characteristic = await service.getCharacteristic(profile.measurement)
            writeCharacteristic = await service.getCharacteristic(profile.write)
            parseWeight = parseSenssunWeight
            break
          } catch {
            characteristic = undefined
            writeCharacteristic = undefined
          }
        }
      }
      if (!characteristic) {
        device.gatt?.disconnect()
        setMessage(`${device.name || 'La balanza'} fue detectada, pero no expone un perfil de peso compatible.`)
        return
      }
      if (weighingStepRef.current === 'idle' || weighingStepRef.current === 'reading') updateWeighingStep('wake')
      await characteristic.startNotifications()
      setDeviceName(device.name || 'Balanza Bluetooth')
      setNotificationCount(0)
      setLastPacketHex('')
      setPacketHistory([])
      setConnected(true)
      setMessage('Conectada. Súbete una vez para activar la balanza; te guiaremos para la segunda subida.')
      characteristic.addEventListener('characteristicvaluechanged', (event) => {
        const data = (event.target as EventTarget & { value?: DataView }).value
        if (!data) return
        const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        const packetHex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')
        setNotificationCount((count) => count + 1)
        setLastPacketHex(packetHex)
        setPacketHistory((packets) => [...packets, packetHex].slice(-32))
        const ifB2Reading = parseIfB2Weight(data)
        if (ifB2Reading) {
          const currentStep = weighingStepRef.current
          if (currentStep === 'wake') {
            updateWeighingStep('step-off')
            setMessage('La balanza ya se activó. Bájate y luego prepara la segunda subida para medir.')
            return
          }
          if (currentStep === 'step-off' || (currentStep !== 'second' && currentStep !== 'reading')) return
          setWeight(ifB2Reading.weight)
          setUnit(ifB2Reading.unit)
          if (currentStep === 'second') {
            updateWeighingStep('reading')
            setMessage('Lectura de la segunda subida recibida. Revísala antes de guardarla.')
          }
          return
        }
        const reading = parseWeight(data)
        if (!reading) return
        setWeight(reading.weight)
        setUnit(reading.unit)
        updateWeighingStep('reading')
      })
      if (writeCharacteristic?.writeValueWithResponse) {
        const now = new Date()
        const dayOfYear = Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(now.getFullYear(), 0, 0)) / 86_400_000)
        const dateCommand = createSenssunCommand(0x30, [now.getFullYear() % 100, dayOfYear >> 8, dayOfYear & 0xff])
        const timeCommand = createSenssunCommand(0x31, [now.getHours(), now.getMinutes(), now.getSeconds()])
        try {
          await writeCharacteristic.writeValueWithResponse(dateCommand)
          await writeCharacteristic.writeValueWithResponse(timeCommand)
        } catch {
          setMessage('Balanza conectada; no se pudo sincronizar la hora, pero puedes intentar recibir el peso.')
        }
      }
      device.addEventListener('gattserverdisconnected', () => {
        if (weighingStepRef.current === 'wake') updateWeighingStep('step-off')
        setConnected(false)
        setDeviceName('')
        if (weighingStepRef.current !== 'reading') setWeight(null)
        if (weighingStepRef.current === 'step-off' || weighingStepRef.current === 'second') {
          setMessage('La balanza se durmió. Toca Reconectar para continuar con la segunda subida.')
        } else if (weighingStepRef.current === 'reading') {
          setMessage('La balanza se durmió; tu lectura sigue disponible para guardarla.')
        }
      })
    } catch (error) {
      const cancelled = error instanceof Error && (error.name === 'NotFoundError' || error.message.toLowerCase().includes('cancel'))
      setMessage(cancelled ? 'Conexión cancelada.' : 'No se pudo conectar con el dispositivo Bluetooth. Verifica que esté encendido y cerca del teléfono.')
    }
  }

  const prepareSecondWeighing = () => {
    updateWeighingStep('second')
    setMessage('Ahora súbete por segunda vez. La lectura nueva aparecerá aquí para que puedas guardarla.')
  }

  const disconnectScale = () => {
    updateWeighingStep('idle')
    const device = deviceRef.current
    deviceRef.current = null
    device?.gatt?.disconnect()
    setConnected(false)
    setDeviceName('')
    setWeight(null)
    setMessage('Desconectada. Puedes conectarla de nuevo cuando quieras.')
  }

  const selectProfile = (profileId: string) => {
    if (profileId === activeProfileId || !profiles.some((item) => item.id === profileId)) return
    try {
      saveAppData({ profiles, entries: allEntries, activeProfileId: profileId })
      if (connected || weight !== null) disconnectScale()
      setManualValue('')
      setActiveProfileId(profileId)
      setShowAll(false)
      setMessage(`Perfil activo: ${profiles.find((item) => item.id === profileId)?.name ?? ''}.`)
    } catch {
      setMessage('No se pudo cambiar el perfil activo.')
    }
  }

  const createProfile = (values: Omit<UserProfile, 'id' | 'createdAt'>) => {
    const nextProfile: UserProfile = { ...values, id: crypto.randomUUID(), createdAt: new Date().toISOString() }
    const nextProfiles = [...profiles, nextProfile]
    try {
      saveAppData({ profiles: nextProfiles, entries: allEntries, activeProfileId: nextProfile.id })
      if (connected || weight !== null) disconnectScale()
      setManualValue('')
      setProfiles(nextProfiles)
      setActiveProfileId(nextProfile.id)
      setShowAll(false)
      setMessage(`Perfil de ${nextProfile.name} creado.`)
    } catch {
      setMessage('No se pudo guardar el nuevo perfil en este dispositivo.')
    }
  }

  const updateProfile = (updatedProfile: UserProfile) => {
    const nextProfiles = profiles.map((item) => item.id === updatedProfile.id ? updatedProfile : item)
    try {
      saveAppData({ profiles: nextProfiles, entries: allEntries, activeProfileId })
      setProfiles(nextProfiles)
      setMessage(`Perfil de ${updatedProfile.name} guardado.`)
    } catch {
      setMessage('No se pudieron guardar los cambios del perfil.')
    }
  }

  const deleteProfile = (profileId: string) => {
    if (profiles.length <= 1) return
    const nextProfiles = profiles.filter((item) => item.id !== profileId)
    const nextEntries = allEntries.filter((entry) => entry.profileId !== profileId)
    const nextActiveProfileId = profileId === activeProfileId ? nextProfiles[0].id : activeProfileId
    try {
      saveAppData({ profiles: nextProfiles, entries: nextEntries, activeProfileId: nextActiveProfileId })
      if (profileId === activeProfileId) {
        if (connected || weight !== null) disconnectScale()
        setManualValue('')
      }
      setAllEntries(nextEntries)
      setProfiles(nextProfiles)
      setActiveProfileId(nextActiveProfileId)
      setShowAll(false)
      setMessage('Perfil y sus pesadas eliminados de este dispositivo.')
    } catch {
      setMessage('No se pudo eliminar el perfil. Los datos se conservaron.')
    }
  }

  const deleteEntry = (entryId: string) => {
    const entry = entries.find((item) => item.id === entryId)
    if (!entry || !window.confirm(`¿Eliminar la pesada de ${entry.weight.toFixed(2)} ${entry.unit}? Esta acción no se puede deshacer.`)) return
    const nextEntries = allEntries.filter((item) => item.id !== entryId)
    try {
      saveAppData({ profiles, entries: nextEntries, activeProfileId })
      setAllEntries(nextEntries)
      setMessage('Pesada eliminada del historial.')
    } catch {
      setMessage('No se pudo eliminar la pesada. Los datos se conservaron.')
    }
  }

  const clearProfileHistory = () => {
    if (!entries.length || !window.confirm(`¿Eliminar las ${entries.length} pesadas del historial de ${profile.name}? Los perfiles y sus datos no se modificarán.`)) return
    const nextEntries = allEntries.filter((entry) => entry.profileId !== profile.id)
    try {
      saveAppData({ profiles, entries: nextEntries, activeProfileId })
      setAllEntries(nextEntries)
      setShowAll(false)
      setMessage(`Se eliminaron todas las pesadas de ${profile.name}.`)
    } catch {
      setMessage('No se pudo borrar el historial. Los datos se conservaron.')
    }
  }

  const submitManual = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = Number(manualValue.replace(',', '.'))
    if (!Number.isFinite(value) || value <= 0 || value > 1000) {
      setMessage('Escribe un peso válido mayor que cero.')
      return
    }
    saveWeight(value, 'Manual', unit)
    setManualValue('')
  }

  const visibleEntries = showAll ? entries : entries.slice(0, 4)

  return (
    <main className="app-shell">
      <div className="app-frame">
        <header className="topbar">
          <a className="brand" href="#inicio" aria-label="Peso, inicio"><span className="brand-mark"><Scale aria-hidden="true" /></span><span>PESO<span className="brand-dot">.</span></span></a>
          <span className="local-badge"><span className="status-dot" /> Solo en este celu</span>
        </header>

        <section className="welcome" id="inicio">
          <p className="eyebrow">TU REGISTRO PERSONAL</p>
          <h1>{activeView === 'pesadas' ? 'Un dato a la vez.' : activeView === 'historial' ? 'Tu historial.' : activeView === 'reportes' ? 'Tus indicadores.' : 'Tus perfiles.'}</h1>
          <p className="welcome-copy">{activeView === 'pesadas' ? 'Conecta tu balanza y guarda tus pesadas de forma simple.' : activeView === 'historial' ? 'Consulta las mediciones guardadas para este perfil.' : activeView === 'reportes' ? 'Una lectura orientativa de tu evolución y tus datos.' : 'Administra las personas que usan este dispositivo.'}</p>
        </section>

        {activeView === 'pesadas' && <>
        <section className="weigh-card" aria-labelledby="weight-heading">
          <div className="card-topline"><span id="weight-heading">PESO ACTUAL</span><span className={`connection-state ${connected ? 'is-connected' : ''}`}><span className="status-dot" />{connected ? 'Conectada' : 'Sin conexión'}</span></div>
          <div className="weight-reading" aria-live="polite"><span className="weight-value">{weight !== null ? weight.toFixed(2) : '— —'}</span><span className="weight-unit">{weight !== null ? unit : 'kg'}</span></div>
          <div className="reading-note">{connected ? deviceName : weighingStep === 'reading' && weight !== null ? 'Lectura lista para guardar' : latest ? `Última pesada · ${formatDate(latest.createdAt)}` : 'Tu próxima lectura aparecerá aquí'}</div>
          {connected && weighingStep === 'step-off' ? <div className="flow-note" role="status"><span className="flow-step-label">PASO 1 COMPLETADO</span><p>La balanza ya despertó. Bájate y prepara la segunda subida.</p><button className="secondary-button" onClick={prepareSecondWeighing}>Ya me bajé · preparar medición</button></div> : connected && weighingStep === 'second' ? <div className="ready-note" role="status"><Signal size={16} aria-hidden="true" /><span>Paso 2 de 2 · Súbete otra vez para recibir tu peso.</span></div> : connected && weighingStep === 'wake' ? <div className="flow-note" role="status"><span className="flow-step-label">PASO 1 DE 2</span><p>Súbete una vez para despertar la balanza. Cuando se conecte, bájate para prepararla.</p><small>{notificationCount === 0 ? 'Esperando el primer aviso de la balanza…' : `Avisos recibidos: ${notificationCount}`}</small><button className="secondary-button" onClick={prepareSecondWeighing}>Ya me bajé · preparar medición</button></div> : weighingStep === 'reading' && weight !== null ? <button className="primary-button save-live" onClick={saveCurrentWeight}><Check size={18} aria-hidden="true" /> Guardar pesada</button> : connected ? <div className="ready-note" role="status"><Signal size={16} aria-hidden="true" /><span>{notificationCount === 0 ? 'Conectada · esperando una lectura.' : `Avisos recibidos: ${notificationCount}`}{lastPacketHex && <small className="bluetooth-packet">Último paquete: {lastPacketHex}</small>}</span></div> : <button className="primary-button" onClick={connectScale}><Bluetooth size={18} aria-hidden="true" /> {deviceRef.current ? 'Reconectar balanza' : 'Conectar balanza'}</button>}
          {connected && packetHistory.length > 0 && <button type="button" className="text-button packet-copy-button" onClick={copyPacketHistory}>Copiar últimos {packetHistory.length} avisos</button>}
          {connected && <button className="text-button disconnect-button" onClick={disconnectScale}><BluetoothConnected size={16} aria-hidden="true" /> Desconectar</button>}
        </section>
        </>}

        {message && <div className="notice" role="status"><span>{message}</span><button aria-label="Cerrar aviso" onClick={() => setMessage('')}><X size={16} /></button></div>}

        {activeView === 'perfiles' && ready && profiles.length > 0 && <UserProfileCard profiles={profiles} activeProfileId={activeProfileId} recordCount={entries.length} onSelect={selectProfile} onCreate={createProfile} onSave={updateProfile} onDelete={deleteProfile} />}
        {activeView === 'reportes' && <WeightMetrics profile={profile} entries={entries} weightKg={metricsWeightKg} isCurrentReading={connected && weight !== null} />}

        {activeView === 'pesadas' && <section className="manual-section" aria-labelledby="manual-heading">
          <div className="section-heading"><div><p className="eyebrow">TAMBIÉN PUEDES</p><h2 id="manual-heading">Anotar a mano</h2></div><span className="manual-icon"><Plus size={19} aria-hidden="true" /></span></div>
          <form className="manual-form" onSubmit={submitManual}>
            <label className="sr-only" htmlFor="manual-weight">Peso en kilogramos o libras</label>
            <input id="manual-weight" inputMode="decimal" type="text" placeholder="Ej. 68,4" value={manualValue} onChange={(event) => setManualValue(event.target.value)} />
            <label className="sr-only" htmlFor="weight-unit">Unidad</label>
            <select id="weight-unit" value={unit} onChange={(event) => setUnit(event.target.value as 'kg' | 'lb')}><option value="kg">kg</option><option value="lb">lb</option></select>
            <button className="manual-submit" type="submit" aria-label="Guardar peso manual"><ChevronRight size={20} aria-hidden="true" /></button>
          </form>
        </section>}

        {activeView === 'historial' && <section className="history-section" aria-labelledby="history-heading">
          <div className="section-heading history-heading"><div><p className="eyebrow">TU CAMINO</p><h2 id="history-heading">Historial</h2></div><div className="history-actions"><span className="history-count">{entries.length} {entries.length === 1 ? 'pesada' : 'pesadas'}</span>{entries.length > 0 && <button type="button" className="text-button delete-history-button" onClick={clearProfileHistory}>Borrar historial</button>}</div></div>
          {entries.length === 0 ? <div className="empty-state"><History size={22} aria-hidden="true" /><p>Aún no hay pesadas</p><span>La primera es el comienzo del registro.</span></div> : <div className="entry-list">{visibleEntries.map((entry) => <article className="entry-row" key={entry.id}><span className="entry-marker" aria-hidden="true" /><div className="entry-info"><strong>{formatDate(entry.createdAt)}</strong><span>{entry.source === 'Bluetooth' ? 'Balanza Bluetooth' : 'Registro manual'}</span></div><div className="entry-measure"><strong>{entry.weight.toFixed(2)}</strong><span>{entry.unit}</span></div><button type="button" className="delete-entry-button" aria-label={`Eliminar pesada de ${entry.weight.toFixed(2)} ${entry.unit}, ${formatDate(entry.createdAt)}`} onClick={() => deleteEntry(entry.id)}><Trash2 size={16} aria-hidden="true" /></button></article>)}</div>}
          {entries.length > 4 && <button className="text-button show-more" onClick={() => setShowAll((value) => !value)}>{showAll ? 'Mostrar menos' : 'Ver todas las pesadas'} <ChevronRight size={16} aria-hidden="true" /></button>}
        </section>}

        <nav className="bottom-nav" aria-label="Secciones principales">
          <button type="button" className={`bottom-nav-item ${activeView === 'pesadas' ? 'is-active' : ''}`} aria-current={activeView === 'pesadas' ? 'page' : undefined} onClick={() => setActiveView('pesadas')}><Scale aria-hidden="true" /><span>Pesadas</span></button>
          <button type="button" className={`bottom-nav-item ${activeView === 'historial' ? 'is-active' : ''}`} aria-current={activeView === 'historial' ? 'page' : undefined} onClick={() => setActiveView('historial')}><History aria-hidden="true" /><span>Historial</span></button>
          <button type="button" className={`bottom-nav-item ${activeView === 'reportes' ? 'is-active' : ''}`} aria-current={activeView === 'reportes' ? 'page' : undefined} onClick={() => setActiveView('reportes')}><ChartNoAxesCombined aria-hidden="true" /><span>Reportes</span></button>
          <button type="button" className={`bottom-nav-item ${activeView === 'perfiles' ? 'is-active' : ''}`} aria-current={activeView === 'perfiles' ? 'page' : undefined} onClick={() => setActiveView('perfiles')}><UserRound aria-hidden="true" /><span>Perfiles</span></button>
        </nav>

        {activeView === 'pesadas' && <footer className="app-footer"><button className="help-button" aria-label="Cómo conectar la balanza" title="Cómo conectar tu IF928B" onClick={() => setMessage('No la emparejes desde Ajustes. En Chrome Android, conecta el IF928B desde aquí, súbete una vez para despertarla, bájate y sigue el aviso para la segunda subida.')}><CircleHelp size={16} aria-hidden="true" /> Ayuda para conectar</button></footer>}
      </div>
    </main>
  )
}
