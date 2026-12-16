'use client'

import { useEffect, useState } from 'react'
import { Check, UserRound } from 'lucide-react'

export type UserProfile = {
  heightCm: number | null
  age: number | null
  sex: 'female' | 'male' | 'unspecified'
}

type UserProfileProps = {
  profile: UserProfile
  onSave: (profile: UserProfile) => void
}

export function UserProfileCard({ profile, onSave }: UserProfileProps) {
  const [height, setHeight] = useState(profile.heightCm?.toString() ?? '')
  const [age, setAge] = useState(profile.age?.toString() ?? '')
  const [sex, setSex] = useState<UserProfile['sex']>(profile.sex)
  const [error, setError] = useState('')

  useEffect(() => {
    setHeight(profile.heightCm?.toString() ?? '')
    setAge(profile.age?.toString() ?? '')
    setSex(profile.sex)
  }, [profile])

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const heightCm = Number(height)
    const parsedAge = age.trim() ? Number(age) : null
    if (!Number.isFinite(heightCm) || heightCm < 70 || heightCm > 250) {
      setError('La estatura debe estar entre 70 y 250 cm.')
      return
    }
    if (parsedAge !== null && (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120)) {
      setError('La edad debe ser un número entero entre 1 y 120.')
      return
    }
    setError('')
    onSave({ heightCm, age: parsedAge, sex })
  }

  return (
    <section className="profile-section" aria-labelledby="profile-heading">
      <div className="section-heading">
        <div><p className="eyebrow">UN SOLO USUARIO</p><h2 id="profile-heading">Mi perfil</h2></div>
        <span className="manual-icon"><UserRound size={18} aria-hidden="true" /></span>
      </div>
      <form className="profile-form" onSubmit={submit}>
        <label className="profile-field">
          <span>Estatura <small>necesaria para el IMC</small></span>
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
        {error && <p className="profile-error" role="alert">{error}</p>}
        <button className="secondary-button" type="submit"><Check size={16} aria-hidden="true" /> Guardar perfil en este dispositivo</button>
      </form>
      <p className="privacy-note">Solo se guarda en este celular. La estatura sirve para estimar el IMC; la edad y el sexo quedan disponibles para métricas futuras.</p>
    </section>
  )
}
