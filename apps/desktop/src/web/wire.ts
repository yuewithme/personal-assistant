import type { Actions } from '../shared'

// Local device management, shell and system clipboard access stay in Electron.
export const webActions = ['workbench','saveWork','capture','preview','openProject','openDoc','manage','attach',
  'restore','removeItem','complete','reschedule','editTask','chooseTime','search','copyBaseline','importExcel',
  'appendRecord','saveDoc','createDoc','favorite','reassign'] as const satisfies readonly (keyof Actions)[]
