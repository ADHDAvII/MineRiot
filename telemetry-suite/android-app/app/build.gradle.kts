plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val webProjectDir = rootProject.projectDir.resolve("../..").canonicalFile
val webDistDir = webProjectDir.resolve("dist")
val generatedWebAssetsDir = layout.buildDirectory.dir("generated/webAssets")

val buildWebApp by tasks.registering(Exec::class) {
    workingDir = webProjectDir
    inputs.dir(webProjectDir.resolve("src"))
    inputs.dir(webProjectDir.resolve("public"))
    inputs.files(
        webProjectDir.resolve("index.html"),
        webProjectDir.resolve("package.json"),
        webProjectDir.resolve("package-lock.json"),
        webProjectDir.resolve("vite.config.ts"),
        webProjectDir.resolve("tsconfig.json"),
    )
    outputs.dir(webDistDir)
    commandLine("npm", "run", "build", "--", "--base=./")
}

val syncWebAppAssets by tasks.registering(Sync::class) {
    dependsOn(buildWebApp)
    from(webDistDir)
    into(generatedWebAssetsDir)
}

android {
    namespace = "com.whattomine.telemetry"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.whattomine.telemetry"
        minSdk = 26
        targetSdk = 36
        versionCode = 13
        versionName = "2.1.5"
    }

    sourceSets.getByName("main").assets.srcDir(generatedWebAssetsDir)

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

tasks.named("preBuild").configure {
    dependsOn(syncWebAppAssets)
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.8.0")
    implementation("androidx.webkit:webkit:1.13.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20261213")
}
