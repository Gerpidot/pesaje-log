'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bluetooth, BluetoothConnected, Check, ChevronRight, CircleHelp, History, Plus, Scale, Signal, X } from 'lucide-react'

type Entry = { id: string; weight: number; unit: 'kg' | 'lb'; createdAt: string; source: 'Bluetooth' | 'Manual' }
type WeightCharacteristic = { value?: DataView; startNotifications: () => Promise<unknown>; addEventListener: (name: 'characteristicvaluechanged', listener: (event: Event) => void) => void; writeValueWithResponse?: (value: BufferSource) => Promise<void> }
type WeightService = { getCharacteristic: (uuid: string) => Promise<WeightCharacteristic> }
type WeightGattServer = { getPrimaryService: (uuid: string) => Promise<WeightService> }
type BluetoothDeviceLike = { name?: string | null; gatt?: { connect: () => Promise<WeightGattServer>; disconnect: () => void }; addEventListener: (name: 'gattserverdisconnected', listener: () => void) => void }
type BluetoothNavigator = Navigator & { bluetooth?: { requestDevice: (options: { acceptAllDevices: true; optionalServices: string[] }) => Promise<BluetoothDeviceLike> } }
type ParsedWeight = { weight: number; unit: 'kg' | 'lb' }
type WeightParser = (data: DataView) => ParsedWeight | null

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

const STORAGE_KEY = 'pesada-historial-v1'
const formatDate = (value: string) => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))

export function ScaleLog() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [weight, setWeight] = useState<number | null>(null)
  const [connected, setConnected] = useState(false)
  const [deviceName, setDeviceName] = useState('')
  const [unit, setUnit] = useState<'kg' | 'lb'>('kg')
  const [manualValue, setManualValue] = useState('')
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [notificationCount, setNotificationCount] = useState(0)
  const [lastPacketHex, setLastPacketHex] = useState('')
  const [packetHistory, setPacketHistory] = useState<string[]>([])

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved) setEntries(JSON.parse(saved) as Entry[])
    } catch {
      setMessage('No se pudo leer el historial guardado en este dispositivo.')
    }
    setReady(true)
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  }, [])

  useEffect(() => {
    if (ready) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  }, [entries, ready])

  const latest = entries[0]
  const sameUnitEntries = entries.filter((item) => item.unit === unit)
  const average = useMemo(() => sameUnitEntries.length ? sameUnitEntries.reduce((sum, item) => sum + item.weight, 0) / sameUnitEntries.length : null, [sameUnitEntries])

  const saveWeight = useCallback((value: number, source: Entry['source'], valueUnit: Entry['unit']) => {
    if (!Number.isFinite(value) || value <= 0 || value > 1000) return
    setEntries((current) => [{ id: crypto.randomUUID(), weight: value, unit: valueUnit, createdAt: new Date().toISOString(), source }, ...current])
    setMessage('Pesada guardada en este dispositivo.')
  }, [])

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
    const bluetooth = (navigator as BluetoothNavigator).bluetooth
    if (!bluetooth) {
      setMessage('Este navegador no permite Bluetooth LE. Prueba Chrome en Android o registra la pesada manualmente.')
      return
    }
    try {
      const device = await bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['weight_scale', 'battery_service', ...SENSUN_PROFILES.map((profile) => profile.service)],
      })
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
      await characteristic.startNotifications()
      setDeviceName(device.name || 'Balanza Bluetooth')
      setNotificationCount(0)
      setLastPacketHex('')
      setPacketHistory([])
      setConnected(true)
      setMessage('Balanza conectada. Súbete para recibir una lectura.')
      characteristic.addEventListener('characteristicvaluechanged', (event) => {
        const data = (event.target as EventTarget & { value?: DataView }).value
        if (!data) return
        const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        const packetHex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')
        setNotificationCount((count) => count + 1)
        setLastPacketHex(packetHex)
        setPacketHistory((packets) => [...packets, packetHex].slice(-32))
        const reading = parseWeight(data)
        if (!reading) return
        setWeight(reading.weight)
        setUnit(reading.unit)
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
        setConnected(false)
        setDeviceName('')
      })
    } catch (error) {
      const cancelled = error instanceof Error && (error.name === 'NotFoundError' || error.message.toLowerCase().includes('cancel'))
      setMessage(cancelled ? 'Conexión cancelada.' : 'No se pudo conectar con el dispositivo Bluetooth. Verifica que esté encendido y cerca del teléfono.')
    }
  }

  const disconnectScale = () => {
    setConnected(false)
    setDeviceName('')
    setMessage('Desconectada. Puedes conectarla de nuevo cuando quieras.')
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
          <h1>Un dato a la vez.</h1>
          <p className="welcome-copy">Conecta tu balanza y guarda tus pesadas de forma simple.</p>
        </section>

        <section className="weigh-card" aria-labelledby="weight-heading">
          <div className="card-topline"><span id="weight-heading">PESO ACTUAL</span><span className={`connection-state ${connected ? 'is-connected' : ''}`}><span className="status-dot" />{connected ? 'Conectada' : 'Sin conexión'}</span></div>
          <div className="weight-reading" aria-live="polite"><span className="weight-value">{weight !== null ? weight.toFixed(2) : '— —'}</span><span className="weight-unit">{weight !== null ? unit : 'kg'}</span></div>
          <div className="reading-note">{connected ? deviceName : latest ? `Última pesada · ${formatDate(latest.createdAt)}` : 'Tu próxima lectura aparecerá aquí'}</div>
          {connected && weight !== null ? <button className="primary-button save-live" onClick={() => saveWeight(weight, 'Bluetooth', unit)}><Check size={18} aria-hidden="true" /> Guardar pesada</button> : connected ? <div className="ready-note" role="status"><Signal size={16} aria-hidden="true" /><span>{notificationCount === 0 ? 'Conectada · 0 avisos recibidos. Súbete a la balanza.' : `Avisos recibidos: ${notificationCount}`}{lastPacketHex && <small className="bluetooth-packet">Último paquete: {lastPacketHex}</small>}</span></div> : <button className="primary-button" onClick={connectScale}><Bluetooth size={18} aria-hidden="true" /> Conectar balanza</button>}
          {connected && packetHistory.length > 0 && <button type="button" className="text-button packet-copy-button" onClick={copyPacketHistory}>Copiar últimos {packetHistory.length} avisos</button>}
          {connected && <button className="text-button disconnect-button" onClick={disconnectScale}><BluetoothConnected size={16} aria-hidden="true" /> Desconectar</button>}
        </section>

        {message && <div className="notice" role="status"><span>{message}</span><button aria-label="Cerrar aviso" onClick={() => setMessage('')}><X size={16} /></button></div>}

        <section className="manual-section" aria-labelledby="manual-heading">
          <div className="section-heading"><div><p className="eyebrow">TAMBIÉN PUEDES</p><h2 id="manual-heading">Anotar a mano</h2></div><span className="manual-icon"><Plus size={19} aria-hidden="true" /></span></div>
          <form className="manual-form" onSubmit={submitManual}>
            <label className="sr-only" htmlFor="manual-weight">Peso en kilogramos o libras</label>
            <input id="manual-weight" inputMode="decimal" type="text" placeholder="Ej. 68,4" value={manualValue} onChange={(event) => setManualValue(event.target.value)} />
            <label className="sr-only" htmlFor="weight-unit">Unidad</label>
            <select id="weight-unit" value={unit} onChange={(event) => setUnit(event.target.value as 'kg' | 'lb')}><option value="kg">kg</option><option value="lb">lb</option></select>
            <button className="manual-submit" type="submit" aria-label="Guardar peso manual"><ChevronRight size={20} aria-hidden="true" /></button>
          </form>
        </section>

        <section className="history-section" aria-labelledby="history-heading">
          <div className="section-heading history-heading"><div><p className="eyebrow">TU CAMINO</p><h2 id="history-heading">Historial</h2></div><span className="history-count">{entries.length} {entries.length === 1 ? 'pesada' : 'pesadas'}</span></div>
          {entries.length === 0 ? <div className="empty-state"><History size={22} aria-hidden="true" /><p>Aún no hay pesadas</p><span>La primera es el comienzo del registro.</span></div> : <div className="entry-list">{visibleEntries.map((entry) => <article className="entry-row" key={entry.id}><span className="entry-marker" aria-hidden="true" /><div className="entry-info"><strong>{formatDate(entry.createdAt)}</strong><span>{entry.source === 'Bluetooth' ? 'Balanza Bluetooth' : 'Registro manual'}</span></div><div className="entry-measure"><strong>{entry.weight.toFixed(2)}</strong><span>{entry.unit}</span></div></article>)}</div>}
          {entries.length > 4 && <button className="text-button show-more" onClick={() => setShowAll((value) => !value)}>{showAll ? 'Mostrar menos' : 'Ver todas las pesadas'} <ChevronRight size={16} aria-hidden="true" /></button>}
        </section>

        <footer className="app-footer"><span>Este dispositivo</span><span className="footer-divider" /><span>{average !== null ? `Promedio · ${average.toFixed(1)} ${unit}` : 'Tus datos, bajo tu control'}</span><button className="help-button" aria-label="Cómo conectar la balanza" title="Cómo conectar tu IF928B" onClick={() => setMessage('No la emparejes desde Ajustes. Abre esta página en Chrome Android, activa Bluetooth y conecta el IF928B desde aquí.')}><CircleHelp size={16} aria-hidden="true" /></button></footer>
      </div>
    </main>
  )
}
