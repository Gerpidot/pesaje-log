import type { ActivityLevel, UserProfile } from '@/lib/profile-storage'

const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  'very-high': 1.9,
}

export function toKilograms(weight: number, unit: 'kg' | 'lb') {
  return unit === 'kg' ? weight : weight * 0.45359237
}

export function calculateWeightStatistics(profile: UserProfile, weightKg: number | null) {
  const heightCm = profile.heightCm
  const hasWeight = weightKg !== null && Number.isFinite(weightKg) && weightKg > 0
  const adult = profile.age !== null && profile.age >= 18
  const bmi = hasWeight && heightCm !== null && heightCm > 0
    ? weightKg / ((heightCm / 100) ** 2)
    : null
  const referenceMin = adult && heightCm !== null ? 18.5 * (heightCm / 100) ** 2 : null
  const referenceMax = adult && heightCm !== null ? 24.9 * (heightCm / 100) ** 2 : null
  const basalKcal = adult && profile.age !== null && profile.sex !== 'unspecified' && heightCm !== null && heightCm > 0 && hasWeight
    ? 10 * weightKg + 6.25 * heightCm - 5 * profile.age + (profile.sex === 'male' ? 5 : -161)
    : null
  const dailyKcal = basalKcal !== null && basalKcal > 0 && profile.activityLevel
    ? basalKcal * ACTIVITY_FACTORS[profile.activityLevel]
    : null

  return {
    bmi,
    adult,
    referenceMin,
    referenceMax,
    basalKcal: basalKcal !== null && basalKcal > 0 ? basalKcal : null,
    dailyKcal,
    differenceKg: hasWeight && profile.targetWeight !== null && profile.targetWeight > 0
      ? weightKg - profile.targetWeight
      : null,
  }
}
