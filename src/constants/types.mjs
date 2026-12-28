// caractéristiques graphiques des types (ttype) : couleurs et icônes
export const types = {
  // Types des fiches
  5: { icon: 'build' },
  10: { icon: 'format_paint' },
  15: { icon: 'construction' },
  20: { icon: 'handyman' },
  25: { icon: 'warning' },
  30: { icon: 'more_horiz' },
  // Types des tâches
  35: { icon: 'format_paint' },
  40: { icon: 'water_drop' },
  45: { icon: 'electrical_services' },
  50: { icon: 'meeting_room' },
  55: { icon: 'layers' },
  60: { icon: 'weekend' },
  65: { icon: 'construction' },
  70: { icon: 'cleaning_services' },
  75: { icon: 'more_horiz' },
}
export function getTypeIcon(idType) {
  return types[idType]?.icon ?? 'help_outline'
}
