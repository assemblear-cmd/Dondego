package dondeg.app.ui

import android.content.Context

enum class AppThemeMode(val wireValue: String) {
    Light("light"),
    Dark("dark"),
}

/** Persists the non-sensitive, device-local color theme preference. */
object AppTheme {
    private const val PREFS = "dondego_prefs"
    private const val KEY_THEME = "app_theme"

    fun stored(context: Context): AppThemeMode? =
        context.applicationContext
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_THEME, null)
            ?.let { stored -> AppThemeMode.entries.firstOrNull { it.wireValue == stored } }

    fun persist(context: Context, mode: AppThemeMode) {
        context.applicationContext
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_THEME, mode.wireValue)
            .apply()
    }
}
