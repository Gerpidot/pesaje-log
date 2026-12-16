'use client'

import { useEffect, useState } from 'react'
import { Check, ChevronDown, Plus, Trash2, UserRound, X } from 'lucide-react'
import type { ActivityLevel, UserProfile } from '@/lib/profile-storage'

export type { UserProfile } from '@/lib/profile-storage'

type UserProfileProps = {
  profiles: UserProfile[]
  activeProfileId: string
  recordCount: number
  onSelect: (profileId: string) => void
  onCreate: (profile: Omit<UserProfile, 'id' | 'createdAt'>) => void
  onSave: (profile: UserProfile) => void
  onDelete: (profileId: string) => void
}

const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string }[] = [
  { value: 'sedentary', label: 'Sedentario' },
  { value: 'light', label: 'Ligero' },
  { value: 'moderate', label: 'Moderado' },
  { value: 'high', label: 'Alto' },
  { value: 'very-high', label: 'Muy alto' },
]

export function UserProfileCard({ profiles, activeProfileId, recordCount, onSelect, onCreate, onSave, onDelete }: UserProfileProps) {
  const profile = profiles.find((item) => item.id === activeProfileId) ?? profiles[0]
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [height, setHeight] = useState('')
  const [age, setAge] = useState('')
  const [sex, setSex] = useState<UserProfile['sex']>('unspecified')
  const [activityLevel, setActivityLevel] = useState<ActivityLevel | ''>('')
  const [targetWeight, setTargetWeight] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!profile || creating) return
    setName(profile.name)
    setHeight(profile.heightCm?.toString() ?? '')
    setAge(profile.age?.toString() ?? '')
    setSex(profile.sex)
    setActivityLevel(profile.activityLevel ?? '')
    setTargetWeight(profile.targetWeight?.toString() ?? '')
    setError('')
  }, [profile, creating])

  const startCreating = () => {
    setCreating(true)
    setName('')
    setHeight('')
    setAge('')
    setSex('unspecified')
    setActivityLevel('')
    setTargetWeight('')
    setError('')
  }

  const cancelCreating = () => {
    setCreating(false)
    setError('')
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedName = name.trim()
    const heightCm = height.trim() ? Number(height) : null
    const parsedAge = age.trim() ? Number(age) : null
    const parsedTarget = targetWeight.trim() ? Number(targetWeight.replace(',', '.')) : null
    if (!trimmedName || trimmedName.length > 60) {
      setError('Escribe un nombre de hasta 60 caracteres.')
      return
    }
    if (heightCm !== null && (!Number.isFinite(heightCm) || heightCm < 70 || heightCm > 250)) {
      setError('La estatura debe estar entre 70 y 250 cm.')
      return
    }
    if (parsedAge !== null && (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120)) {
      setError('La edad debe ser un número entero entre 1 y 120.')
      return
    }
    if (parsedTarget !== null && (!Number.isFinite(parsedTarget) || parsedTarget <= 0 || parsedTarget > 1000)) {
      setError('El peso objetivo debe estar entre 0 y 1000 kg.')
      return
    }
    const values = {
      name: trimmedName,
      heightCm,
      age: parsedAge,
      sex,
      activityLevel: activityLevel || null,
      targetWeight: parsedTarget,
    }
    setError('')
    if (creating) {
      onCreate(values)
      setCreating(false)
    } else if (profile) {
      onSave({ ...profile, ...values })
    }
  }

  const requestDelete = () => {
    if (!profile || profiles.length <= 1) return
    if (!window.confirm(`¿Eliminar el perfil de ${profile.name}?`)) return
    if (recordCount > 0 && !window.confirm(`Este perfil tiene ${recordCount} ${recordCount === 1 ? 'pesada asociada' : 'pesadas asociadas'}. La acción eliminará el perfil y esos registros de este dispositivo. ¿Confirmas la eliminación definitiva?`)) return
    onDelete(profile.id)
  }

  return (
    <section className="profile-section" aria-labelledby="profile-heading">
      <div className="section-heading">
        <div><p className="eyebrow">PERFILES DEL DISPOSITIVO</p><h2 id="profile-heading">Personas</h2></div>
        <span className="manual-icon"><UserRound size={18} aria-hidden="true" /></span>
      </div>
      {!creating && profiles.length > 0 && <div className="profile-selector-row">
        <label className="profile-select-label" htmlFor="active-profile">Perfil activo</label>
        <span className="profile-select-wrap"><select id="active-profile" value={profile?.id ?? ''} onChange={(event) => onSelect(event.target.value)} aria-label="Seleccionar perfil activo">
          {profiles.map((item) => <option key={item.id} value={item.id}>{item.name}{item.id === activeProfileId ? ' · Activo' : ''}</option>)}
        </select><ChevronDown size={16} aria-hidden="true" /></span>
        {profile && <span className="active-profile-badge" role="status">En uso</span>}
      </div>}
      {creating && <p className="profile-mode-note">Nuevo perfil · los datos personales son opcionales.</p>}
      <form className="profile-form" onSubmit={submit}>
        <label className="profile-field">
          <span>Nombre <small>{creating ? 'para identificar el perfil' : 'perfil seleccionado'}</small></span>
          <span className="profile-input-wrap profile-name-wrap"><input aria-label="Nombre de la persona" autoComplete="off" maxLength={60} placeholder="Ej. Alex" value={name} onChange={(event) => setName(event.target.value)} /></span>
        </label>
        <label className="profile-field">
          <span>Estatura <small>opcional · para el IMC</small></span>
          <span className="profile-input-wrap"><input aria-label="Estatura en centímetros" inputMode="decimal" type="number" min="70" max="250" step="0.1" placeholder="Ej. 170" value={height} onChange={(event) => setHeight(event.target.value)} /><span>cm</span></span>
        </label>
        <label className="profile-field">
          <span>Edad <small>opcional</small></span>
          <span className="profile-input-wrap"><input aria-label="Edad en años" inputMode="numeric" type="number" min="1" max="120" step="1" placeholder="Ej. 35" value={age} onChange={(event) => setAge(event.target.value)} /><span>años</span></span>
        </label>
        <label className="profile-field profile-sex-field">
          <span>Sexo para métricas corporales <small>opcional</small></span>
          <select aria-label="Sexo para métricas corporales" value={sex} onChange={(event) => setSex(event.target.value as UserProfile['sex'])}>
            <option value="unspecified">Prefiero no indicarlo</option>
            <option value="female">Mujer</option>
            <option value="male">Hombre</option>
          </select>
        </label>
        <label className="profile-field profile-sex-field">
          <span>Actividad física <small>opcional</small></span>
          <select aria-label="Nivel de actividad física" value={activityLevel} onChange={(event) => setActivityLevel(event.target.value as ActivityLevel | '')}>
            <option value="">Sin configurar</option>
            {ACTIVITY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className="profile-field">
          <span>Peso objetivo <small>opcional</small></span>
          <span className="profile-input-wrap"><input aria-label="Peso objetivo en kilogramos" inputMode="decimal" type="number" min="0.1" max="1000" step="0.1" placeholder="—" value={targetWeight} onChange={(event) => setTargetWeight(event.target.value)} /><span>kg</span></span>
        </label>
        {error && <p className="profile-error" role="alert">{error}</p>}
        <div className="profile-actions">
          <button className="secondary-button" type="submit"><Check size={16} aria-hidden="true" /> {creating ? 'Crear perfil' : 'Guardar cambios'}</button>
          {creating ? <button className="profile-cancel-button" type="button" onClick={cancelCreating}><X size={15} aria-hidden="true" /> Cancelar</button> : <div className="profile-secondary-actions">
            <button className="profile-add-button" type="button" onClick={startCreating}><Plus size={16} aria-hidden="true" /> Agregar persona</button>
            <button className="profile-delete-button" type="button" onClick={requestDelete} disabled={profiles.length <= 1} aria-label={`Eliminar perfil de ${profile?.name ?? ''}`}><Trash2 size={16} aria-hidden="true" /> Eliminar</button>
          </div>}
        </div>
      </form>
      {profiles.length <= 1 && !creating && <p className="profile-delete-note">Mantén al menos un perfil en el dispositivo. Para reemplazarlo, agrega otra persona primero.</p>}
      <p className="privacy-note">Los perfiles y sus pesadas se guardan solo en este dispositivo.</p>
    </section>
  )
}
