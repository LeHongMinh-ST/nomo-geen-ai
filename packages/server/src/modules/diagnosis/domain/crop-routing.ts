import type { DiagnosisDomain, PestDiseaseProfile } from '@prisma/client';

/**
 * Pure domain rule for temporary crop routing: after current vision returns
 * approved profiles, infer the crop only when the winning profile belongs to
 * exactly one species of the diagnosis domain.
 */
function inferSpeciesFromVisionCandidates(
  candidates: Array<{ profileId?: string | null }>,
  profiles: Array<Pick<PestDiseaseProfile, 'id' | 'domain' | 'speciesIds'>>,
  subjectDomain: DiagnosisDomain,
): string | null {
  const topProfileId = candidates.find(
    (candidate) =>
      typeof candidate.profileId === 'string' && candidate.profileId.length > 0,
  )?.profileId;
  if (!topProfileId) return null;
  const profile = profiles.find((item) => item.id === topProfileId);
  if (!profile) return null;
  if (profile.domain && profile.domain !== subjectDomain) return null;

  const speciesIds = Array.isArray(profile.speciesIds)
    ? profile.speciesIds.filter(
        (item): item is string => typeof item === 'string' && item.length > 0,
      )
    : [];
  const matching = Array.from(
    new Set(
      speciesIds.filter((speciesId) => {
        if (subjectDomain === 'LIVESTOCK') {
          return speciesId.startsWith('LIVESTOCK_');
        }
        if (subjectDomain === 'AQUA') return speciesId.startsWith('AQUA_');
        return speciesId.startsWith('CROP_');
      }),
    ),
  );
  return matching.length === 1 ? matching[0] : null;
}

/** The subject with the crop read off the photo, or undefined when unclear. */
export function subjectRefWithInferredSpecies(
  existing: unknown,
  ...vision: Parameters<typeof inferSpeciesFromVisionCandidates>
): Record<string, unknown> | undefined {
  const speciesId = inferSpeciesFromVisionCandidates(...vision);
  if (!speciesId) return undefined;
  const base =
    typeof existing === 'object' &&
    existing !== null &&
    !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>) }
      : {};
  const routing =
    typeof base.cropRouting === 'object' &&
    base.cropRouting !== null &&
    !Array.isArray(base.cropRouting)
      ? { ...(base.cropRouting as Record<string, unknown>) }
      : {};
  return {
    ...base,
    cropRouting: {
      ...routing,
      source: 'VISION',
      inferredSpeciesId: speciesId,
    },
  };
}
