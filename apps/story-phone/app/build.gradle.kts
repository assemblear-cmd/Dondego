plugins {
    id("com.android.application")
}

android {
    namespace = "cl.dondego.stories"
    compileSdk = 37

    defaultConfig {
        applicationId = "cl.dondego.stories"
        minSdk = 33
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"

        // Another server to try a debug build against: -PstoriesApiBase=http://10.0.2.2:3000
        val apiBase = (project.findProperty("storiesApiBase") as String?) ?: "https://dondego.cl"
        buildConfigField("String", "API_BASE", "\"$apiBase\"")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildTypes {
        release {
            // It goes onto one phone over USB and into no store, so the key of the
            // machine that builds it will do.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.19.0")
    testImplementation("junit:junit:4.13.2")
}
