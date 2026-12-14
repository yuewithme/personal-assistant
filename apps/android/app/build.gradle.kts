import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest

plugins {
    alias(libs.plugins.android)
    alias(libs.plugins.kotlin)
    alias(libs.plugins.compose)
    alias(libs.plugins.ksp)
}

val releaseDir = System.getenv("ASSISTANT_ANDROID_RELEASES")?.let(::file) ?: rootProject.file("releases")
val latest = releaseDir.resolve("latest.json")
val lastCode = if (latest.isFile) ((JsonSlurper().parse(latest) as Map<*, *>)["versionCode"] as Number).toInt() else 1
val publishing = gradle.startParameter.taskNames.any { it.substringAfterLast(':') == "publishUpdate" }
val buildCode = providers.gradleProperty("updateCode").orNull?.toInt()
    ?: if (publishing) maxOf(3, lastCode + 1) else maxOf(2, lastCode)
val buildName = providers.gradleProperty("updateName").orNull ?: "1.${buildCode - 1}"
val notes = providers.gradleProperty("updateNotes").orNull.orEmpty().trim()

android {
    namespace = "cn.secretary"
    compileSdk = 35
    defaultConfig {
        applicationId = "cn.secretary"
        minSdk = 33
        targetSdk = 35
        versionCode = buildCode
        versionName = buildName
    }
    buildFeatures { compose = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    // NateScarlet/holiday-cn (MIT). Bundle the exact tables shared with the desktop.
    sourceSets.getByName("main").assets.srcDir("../../../packages/core/src/holiday-cn")
}

dependencies {
    implementation(libs.activity)
    implementation(libs.material)
    implementation(libs.icons)
    implementation(libs.lifecycle)
    implementation(libs.room)
    ksp(libs.compiler)
    implementation(libs.widget)
    implementation(libs.work)
    implementation(libs.okhttp)
    implementation(libs.chinese)
    implementation(libs.barcode)
    testImplementation(libs.junit)
    testImplementation(libs.json)
}

// Personal sideloads must use the same keystore as the originally installed debug build.
tasks.register("publishUpdate") {
    dependsOn("assembleDebug")
    doLast {
        check(buildCode > lastCode && buildName.isNotBlank() && buildName.length <= 60 && notes.length <= 1000)
        val apk = layout.buildDirectory.file("outputs/apk/debug/app-debug.apk").get().asFile
        val digest = MessageDigest.getInstance("SHA-256")
        apk.inputStream().buffered().use { input ->
            val buffer = ByteArray(256 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        val sha = digest.digest().joinToString("") { "%02x".format(it) }
        releaseDir.mkdirs()
        val out = releaseDir.resolve("$sha.apk")
        apk.copyTo(out, overwrite = true)
        val manifest = mapOf("versionCode" to buildCode, "versionName" to buildName,
            "notes" to notes, "sha256" to sha, "size" to out.length())
        val temp = releaseDir.resolve("latest.tmp")
        temp.writeText(JsonOutput.toJson(manifest))
        Files.move(temp.toPath(), latest.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        println("已发布 $buildName ($buildCode) · $out")
    }
}
