plugins {
    id("com.android.application")
}

android {
    namespace = "com.example.lovecheck.demo"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.example.lovecheck.demo"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0-demo"
    }

    signingConfigs {
        create("release") {
            val keystorePath = providers.gradleProperty("LC_KEYSTORE").orNull
            if (keystorePath != null) {
                storeFile = file(keystorePath)
                storePassword = providers.gradleProperty("LC_STORE_PW").get()
                keyAlias = providers.gradleProperty("LC_KEY_ALIAS").get()
                keyPassword = providers.gradleProperty("LC_KEY_PW").get()
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = false
        aidl = false
        buildConfig = false
        shaders = false
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.activity:activity:1.13.0")
}
