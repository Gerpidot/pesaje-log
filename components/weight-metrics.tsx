import type { UserProfile } from '@/components/user-profile'

type WeightMetricsProps = {
  profile: UserProfile
  weightKg: number | null
  isCurrentReading: boolean
}

export function WeightMetrics({ profile, weightKg, isCurrentReading }: WeightMetricsProps) {
  const heightM = profile.heightCm ? profile.heightCm / 100 : null
  const bmi = heightM && weightKg && weightKg > 0 ? weightKg / (heightM * heightM) : null
  const adult = profile.age !== null && profile.age >= 18
  const category = bmi === null || !adult
    ? null
    : bmi < 18.5 ? 'Bajo el rango de referencia'
      : bmi < 25 ? 'Dentro del rango de referencia'
        : bmi < 30 ? 'Sobre el rango de referencia'
          : 'Sobre el rango de referencia'
  const referenceMin = heightM ? 18.5 * heightM * heightM : null
  const referenceMax = heightM ? 24.9 * heightM * heightM : null

  return (
    <section className="metrics-section" aria-labelledby="metrics-heading">
      <div className="section-heading">
        <div><p className="eyebrow">A PARTIR DE TU PESO</p><h2 id="metrics-heading">Indicadores</h2></div>
      </div>
      {!profile.heightCm ? <div className="metrics-empty">Guarda tu estatura en Mi perfil para ver el IMC.</div> : !weightKg ? <div className="metrics-empty">Guarda tu primera pesada para calcular tus indicadores.</div> : (
        <>
          <div className="metrics-grid">
            <article className="metric-card">
              <span>IMC {isCurrentReading ? '· lectura actual' : '· última pesada'}</span>
              <strong>{bmi?.toFixed(1)}</strong>
              <small>{adult ? category : 'Solo orientativo; la clasificación depende de la edad'}</small>
            </article>
            {adult && referenceMin !== null && referenceMax !== null && <article className="metric-card reference-card">
              <span>REFERENCIA DE PESO PARA ADULTOS</span>
              <strong>{referenceMin.toFixed(1)}–{referenceMax.toFixed(1)} <small>kg</small></strong>
              <small>Equivale a un IMC de 18,5–24,9; no es una meta personal.</small>
            </article>}
          </div>
          <p className="metrics-disclaimer">El IMC es una referencia general, no un diagnóstico ni una medida directa de grasa corporal.</p>
        </>
      )}
    </section>
  )
}
