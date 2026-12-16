import { WeightTrendChart } from '@/components/weight-trend-chart'
import type { Entry, UserProfile } from '@/lib/profile-storage'
import { calculateWeightStatistics } from '@/lib/weight-statistics'

type WeightMetricsProps = {
  profile: UserProfile
  entries: Entry[]
  weightKg: number | null
  isCurrentReading: boolean
}

const formatKcal = (value: number | null) => value === null ? null : Math.round(value).toLocaleString('es')

export function WeightMetrics({ profile, entries, weightKg, isCurrentReading }: WeightMetricsProps) {
  const { bmi, adult, referenceMin, referenceMax, basalKcal, dailyKcal, differenceKg } = calculateWeightStatistics(profile, weightKg)
  const bmiCategory = bmi === null || !adult
    ? null
    : bmi < 18.5 ? 'Bajo la referencia adulta'
      : bmi < 25 ? 'Dentro de la referencia adulta'
        : 'Sobre la referencia adulta'
  const currentWeight = weightKg === null ? null : weightKg.toFixed(1)
  const targetWeight = typeof profile.targetWeight === 'number' && Number.isFinite(profile.targetWeight) && profile.targetWeight > 0 ? profile.targetWeight : null
  const roundedDifferenceKg = differenceKg === null ? null : Math.round(differenceKg * 10) / 10
  const differenceLabel = roundedDifferenceKg === null
    ? null
    : roundedDifferenceKg === 0 ? 'En torno al objetivo · diferencia menor de 0,1 kg'
      : roundedDifferenceKg > 0 ? 'por encima del objetivo'
        : 'por debajo del objetivo'
  const bmiDescription = bmi === null
    ? 'Añade estatura y una pesada para calcularlo.'
    : profile.age === null
      ? 'Indica tu edad en Perfiles para mostrar la referencia adulta.'
      : profile.age < 18
        ? 'En menores de 18 años se requieren referencias por edad y sexo.'
        : bmiCategory

  return (
    <section className="metrics-section" aria-labelledby="metrics-heading">
      <div className="section-heading">
        <div><p className="eyebrow">RESUMEN DE TU PROGRESO</p><h2 id="metrics-heading">Indicadores</h2></div>
      </div>
      <div className="metrics-grid">
        <article className="metric-card">
          <span>ÍNDICE DE MASA CORPORAL</span>
          <strong>{bmi === null ? '—' : bmi.toFixed(1)}</strong>
          <small>{bmiDescription}</small>
          {referenceMin !== null && referenceMax !== null
            ? <div className="metric-reference"><span>Referencia adulta</span><strong>{referenceMin.toFixed(1)}–{referenceMax.toFixed(1)} <small>kg</small></strong><small>Para esta estatura · IMC 18,5–24,9</small></div>
            : adult && profile.heightCm === null
              ? <small>Completa la estatura en Perfiles para ver la referencia.</small>
              : null}
        </article>

        <article className="metric-card">
          <span>METABOLISMO BASAL ESTIMADO</span>
          <strong>{formatKcal(basalKcal) ?? '—'}{basalKcal !== null && <small> kcal/día</small>}</strong>
          <small>{basalKcal === null ? 'Añade una pesada y completa edad adulta, estatura y sexo en Perfiles.' : 'Estimación Mifflin–St Jeor en reposo.'}</small>
        </article>

        <article className="metric-card">
          <span>GASTO ENERGÉTICO DIARIO</span>
          <strong>{formatKcal(dailyKcal) ?? '—'}{dailyKcal !== null && <small> kcal/día</small>}</strong>
          <small>{dailyKcal === null ? basalKcal === null ? 'Completa tus datos para calcularlo.' : 'Indica tu nivel de actividad en Perfiles.' : 'Estimación que considera el nivel de actividad.'}</small>
        </article>

        <article className="metric-card current-goal-card">
          <span>PESO ACTUAL Y OBJETIVO</span>
          <div className="current-goal-values">
            <div><small>Actual</small><strong>{currentWeight ?? '—'} <small>kg</small></strong></div>
            <div><small>Objetivo</small><strong>{targetWeight !== null ? <>{targetWeight.toFixed(1)} <small>kg</small></> : '—'}</strong></div>
          </div>
          <small>{isCurrentReading ? 'Lectura en curso' : currentWeight ? 'Última pesada guardada' : 'Registra una pesada; define el objetivo en Perfiles.'}</small>
        </article>

        <article className="metric-card">
          <span>DIFERENCIA AL OBJETIVO</span>
          <strong>{roundedDifferenceKg === null ? '—' : `${roundedDifferenceKg > 0 ? '+' : roundedDifferenceKg < 0 ? '−' : ''}${Math.abs(roundedDifferenceKg).toFixed(1)} kg`}</strong>
          <small>{differenceLabel ?? (targetWeight === null ? 'Define un objetivo en Perfiles para ver la diferencia.' : 'Registra una pesada para ver la diferencia.')}</small>
        </article>
      </div>
      <p className="metrics-disclaimer">El IMC, el metabolismo basal y el gasto diario son estimaciones generales, no diagnósticos ni objetivos de tratamiento. El cálculo del IMC para menores requiere referencias por edad y sexo.</p>

      <div className="metrics-trend-panel">
        <div className="metrics-trend-heading">
          <div><h3>Evolución del peso</h3><p>Compara tus mediciones con el objetivo del perfil.</p></div>
        </div>
        <WeightTrendChart entries={entries} targetWeight={targetWeight} />
      </div>
    </section>
  )
}
