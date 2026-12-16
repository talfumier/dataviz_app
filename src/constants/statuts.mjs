// caractéristiques graphiques des statuts (tstatut) : couleurs et icônes
export const statuts = {
  //  Statuts des fiches
  5: {
    icon: 'schedule',
    color: '#616161',
    bg: '#e9ecef',
  },
  10: {
    icon: 'play_circle',
    color: '#ffffff',
    bg: '#007eaf',
  },
  15: {
    icon: 'pause_circle',
    color: '#ffffff',
    bg: '#bd540c',
  },
  20: {
    icon: 'check_circle',
    color: '#ffffff',
    bg: '#278447',
  },
  // Statuts des tâches
  25: {
    icon: 'schedule',
    color: '#616161',
    bg: '#e9ecef',
  },
  30: {
    icon: 'play_circle',
    color: '#ffffff',
    bg: '#007eaf',
  },
  35: {
    icon: 'hourglass_empty',
    color: '#ffffff',
    bg: '#bd540c',
  },
  40: {
    icon: 'check_circle',
    color: '#ffffff',
    bg: '#278447',
  },
}
export function getStatutStyle(idStatut) {
  return (
    statuts[idStatut] ?? {
      icon: 'help_outline',
      color: '#616161',
      bg: '#e9ecef',
    }
  )
}
