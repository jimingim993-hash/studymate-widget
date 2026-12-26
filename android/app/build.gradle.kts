plugins {
    id("com.android.application")
}

android {
    namespace = "com.ondochastudio.studymate"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ondochastudio.studymate"
        minSdk = 24
        targetSdk = 35
        versionCode = 10602
        versionName = "1.6.2"
    }

    buildFeatures {
        buildConfig = true
    }

    /* 개인 사이드로드용 고정 서명 키 — 매번 같은 키로 서명해야 새 APK로 덮어쓸 수 있다.
       keystore/studymate-release.jks (비밀 아님, android/README.md 참고) */
    signingConfigs {
        create("release") {
            storeFile = rootProject.file("keystore/studymate-release.jks")
            storeType = "PKCS12"
            storePassword = "studymate-ondo-2026"
            keyAlias = "studymate"
            keyPassword = "studymate-ondo-2026"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        resources {
            excludes += setOf("META-INF/*.kotlin_module")
        }
    }
}

dependencies {
    /* androidx 가 끌어오는 kotlin-stdlib 와 예전 kotlin-stdlib-jdk7/jdk8(1.6.x) 이 겹치지 않게 맞춘다 */
    implementation(platform("org.jetbrains.kotlin:kotlin-bom:1.8.22"))
    implementation("androidx.activity:activity:1.9.3")
    implementation("androidx.core:core:1.15.0")
}
