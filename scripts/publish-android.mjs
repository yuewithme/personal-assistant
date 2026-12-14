import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const env = { ...process.env, ORG_GRADLE_PROJECT_updateNotes: process.argv.slice(2).join(' ') }
const windows = process.platform === 'win32'
let gradle = windows ? 'gradlew.bat' : './gradlew'
if (windows) {
  // The workspace can also use the local Android tools without changing system Java.
  const tools = resolve('scratch/p4b/tools')
  const sdk = resolve('scratch/p4b/sdk')
  const jdk = resolve(tools, 'jdk17.0.21_1')
  if (!env.JAVA_HOME && existsSync(jdk)) env.JAVA_HOME = jdk
  if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && existsSync(sdk)) env.ANDROID_HOME = sdk
  if (existsSync(resolve(tools, 'gradle-8.7/bin/gradle.bat'))) gradle = '..\\..\\scratch\\p4b\\tools\\gradle-8.7\\bin\\gradle.bat'
}

const result = spawnSync(gradle + ' :app:publishUpdate -Pksp.incremental=false -Pkotlin.incremental=false --max-workers=4', {
  cwd: 'apps/android', env, stdio: 'inherit', shell: true,
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
