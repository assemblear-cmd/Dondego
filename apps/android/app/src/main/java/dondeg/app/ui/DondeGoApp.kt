package dondeg.app.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.outlined.ConfirmationNumber
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import dondeg.app.R
import dondeg.app.core.data.DondeGoAppContainer
import dondeg.app.core.designsystem.DondeGoTheme
import dondeg.app.core.model.EventKind
import dondeg.app.feature.admin.AdminScreen
import dondeg.app.feature.auth.AuthScreen
import dondeg.app.feature.discover.DiscoverScreen
import dondeg.app.feature.discover.EventsScreen
import dondeg.app.feature.discover.SavedScreen
import dondeg.app.feature.eventdetail.EventDetailScreen
import dondeg.app.feature.organizer.OrganizerEventFormScreen
import dondeg.app.feature.organizer.OrganizerEventScreen
import dondeg.app.feature.organizer.OrganizerEventsScreen
import dondeg.app.feature.organizer.OrganizerPayoutsScreen
import dondeg.app.feature.organizer.OrganizerScreen
import dondeg.app.feature.scanner.ScannerScreen
import dondeg.app.feature.tickets.TicketsScreen
import kotlinx.coroutines.launch

private const val ROUTE_DISCOVER = "discover"
private const val ROUTE_SAVED = "saved"
private const val ROUTE_TICKETS = "tickets"
private const val ROUTE_ACCOUNT = "account"
private const val ROUTE_YOUR_EVENTS = "your_events"
private const val ROUTE_ORGANIZER = "organizer"
// Distinct literal prefixes, so "organizer_event_new" can never be matched as
// an id by the "organizer_event/{id}" pattern.
private const val ROUTE_ORGANIZER_EVENTS = "organizer_events"
private const val ROUTE_ORGANIZER_EVENT = "organizer_event/{id}"
private const val ROUTE_ORGANIZER_EVENT_NEW = "organizer_event_new"
private const val ROUTE_ORGANIZER_EVENT_EDIT = "organizer_event_edit/{id}"
private const val ROUTE_ORGANIZER_PAYOUTS = "organizer_payouts"
private const val ROUTE_SCANNER = "scanner"
private const val ROUTE_EVENT_SCANNER = "scanner/{eventId}"
private const val ROUTE_ADMIN = "admin"
private const val ROUTE_AUTH = "auth"
private const val ROUTE_ONBOARDING = "onboarding/{mode}"
private const val ROUTE_DETAIL = "detail/{kind}/{id}"

private data class Destination(
    val route: String,
    val labelRes: Int,
    val icon: ImageVector,
    val selectedIcon: ImageVector = icon,
)

// Reference-design tab bar: Discover, Saved, Tickets, Account — always the
// same four for everyone. Organizer/scanner/admin tools live in Account.
// The labels are icon-only on screen; `labelRes` survives as the icon's
// accessibility description.
private val BOTTOM_DESTINATIONS = listOf(
    Destination(ROUTE_DISCOVER, R.string.nav_discover, Icons.Outlined.Home, Icons.Filled.Home),
    Destination(ROUTE_SAVED, R.string.nav_saved, Icons.Outlined.FavoriteBorder, Icons.Filled.Favorite),
    Destination(ROUTE_TICKETS, R.string.nav_tickets, Icons.Outlined.ConfirmationNumber),
    Destination(ROUTE_ACCOUNT, R.string.nav_account, Icons.Outlined.Person, Icons.Filled.Person),
)

@Composable
fun DondeGoApp(container: DondeGoAppContainer) {
    val navController = rememberNavController()
    val context = LocalContext.current
    val currentLanguage = LocalConfiguration.current.locales[0].language
    val uriHandler = LocalUriHandler.current
    val view = LocalView.current
    val session by container.authRepository.session.collectAsStateWithLifecycle()
    var selectedTheme by remember { mutableStateOf(AppTheme.stored(context)) }
    val darkTheme = when (selectedTheme) {
        AppThemeMode.Light -> false
        AppThemeMode.Dark -> true
        null -> true
    }

    // The app theme is an in-app preference and can differ from Android's
    // system theme. Keep edge-to-edge system icons readable when that happens,
    // and update them immediately when the user changes the preference.
    SideEffect {
        context.findActivity()?.window?.let { window ->
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = !darkTheme
                isAppearanceLightNavigationBars = !darkTheme
            }
        }
    }

    // Validate the stored token against the backend once on launch; expired
    // sessions are cleared so role-gated UI falls back to logged-out state.
    LaunchedEffect(Unit) { container.authRepository.refresh() }

    val scope = rememberCoroutineScope()
    val likedKeys by container.likesRepository.likedKeys.collectAsStateWithLifecycle()
    // Keep the feed hearts in sync with the account whenever the session changes.
    LaunchedEffect(session) { container.likesRepository.refresh() }
    val onToggleLike: (String) -> Unit = { wireId ->
        if (session == null) {
            navController.navigate(ROUTE_AUTH)
        } else {
            scope.launch { container.likesRepository.toggle(wireId) }
        }
    }

    // Bumped when onboarding/preference edits save, so the personalized feed
    // reloads with the new server-side ordering.
    var prefsVersion by remember { mutableIntStateOf(0) }

    val currentRoute = navController.currentBackStackEntryAsState().value?.destination?.route

    fun switchTab(route: String) {
        navController.navigate(route) {
            launchSingleTop = true
            // No saveState/restoreState. NavController files the saved stack
            // under the popUpTo anchor — Discover — so restoring on the way
            // *to* Discover handed back the very entry that was just popped:
            // Home from an event page put you straight back on the event page.
            // All four tabs are root screens, and a detail screen has no
            // business outliving a tab switch, so popping is all this needs.
            popUpTo(ROUTE_DISCOVER)
        }
    }

    DondeGoTheme(darkTheme = darkTheme) {
        Scaffold(
            bottomBar = {
                NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                    BOTTOM_DESTINATIONS.forEach { destination ->
                        val selected = currentRoute == destination.route
                        NavigationBarItem(
                            selected = selected,
                            onClick = { switchTab(destination.route) },
                            icon = {
                                Icon(
                                    imageVector = if (selected) destination.selectedIcon else destination.icon,
                                    // Icon-only tab bar: the tab name is no
                                    // longer drawn, so it has to reach screen
                                    // readers through the icon itself.
                                    contentDescription = stringResource(destination.labelRes),
                                )
                            },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = MaterialTheme.colorScheme.onBackground,
                                unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                indicatorColor = Color.Transparent,
                            ),
                        )
                    }
                }
            },
        ) { innerPadding ->
            NavHost(
                navController = navController,
                startDestination = ROUTE_DISCOVER,
                modifier = Modifier.padding(innerPadding),
            ) {
                composable(ROUTE_DISCOVER) {
                    DiscoverScreen(
                        discoveryRepository = container.discoveryRepository,
                        eventsRepository = container.eventsRepository,
                        likedKeys = likedKeys,
                        onToggleLike = onToggleLike,
                        onOpenEvent = { kind, id ->
                            navController.navigate("detail/${kind.name}/${id}")
                        },
                        refreshKey = "${session?.id.orEmpty()}-$prefsVersion",
                    )
                }
                composable(ROUTE_SAVED) {
                    SavedScreen(
                        likesRepository = container.likesRepository,
                        likedKeys = likedKeys,
                        onToggleLike = onToggleLike,
                        onOpenEvent = { kind, id ->
                            navController.navigate("detail/${kind.name}/${id}")
                        },
                        isSignedIn = session != null,
                        onSignIn = { navController.navigate(ROUTE_AUTH) },
                    )
                }
                composable(ROUTE_YOUR_EVENTS) {
                    EventsScreen(
                        likesRepository = container.likesRepository,
                        likedKeys = likedKeys,
                        onToggleLike = onToggleLike,
                        onOpenEvent = { kind, id ->
                            navController.navigate("detail/${kind.name}/${id}")
                        },
                        // An own event still in moderation has no public page,
                        // so its row goes straight to the organizer screen.
                        onManageEvent = { rawId ->
                            navController.navigate("organizer_event/$rawId")
                        },
                        isSignedIn = session != null,
                        onSignIn = { navController.navigate(ROUTE_AUTH) },
                    )
                }
                composable(
                    route = ROUTE_DETAIL,
                    arguments = listOf(
                        navArgument("kind") { type = NavType.StringType },
                        navArgument("id") { type = NavType.StringType },
                    ),
                ) { backStackEntry ->
                    val kind = when (backStackEntry.arguments?.getString("kind")) {
                        EventKind.Native.name -> EventKind.Native
                        else -> EventKind.Scraped
                    }
                    val id = backStackEntry.arguments?.getString("id").orEmpty()
                    EventDetailScreen(
                        kind = kind,
                        id = id,
                        repository = container.eventsRepository,
                        viewer = session,
                        nativeWebUrl = { path -> container.webUrl(path) },
                        onOpenExternal = { url -> uriHandler.openUri(url) },
                        // A ticket taken in-app lands in the Tickets tab, so
                        // the confirmation leads straight there.
                        onOpenTickets = { switchTab(ROUTE_TICKETS) },
                        // The organizer view of an event is a real screen now,
                        // so this stays in the app instead of handing the
                        // owner off to the web console in a Custom Tab.
                        onOpenOrganizer = { rawId ->
                            navController.navigate("organizer_event/$rawId")
                        },
                        onBack = { navController.popBackStack() },
                    )
                }
                composable(ROUTE_TICKETS) {
                    TicketsScreen(
                        repository = container.ticketsRepository,
                        session = session,
                        onSignIn = { navController.navigate(ROUTE_AUTH) },
                    )
                }
                composable(ROUTE_ACCOUNT) {
                    AccountScreen(
                        session = session,
                        preferencesRepository = container.preferencesRepository,
                        prefsVersion = prefsVersion,
                        themeMode = if (darkTheme) AppThemeMode.Dark else AppThemeMode.Light,
                        onThemeSelected = { mode ->
                            AppTheme.persist(context, mode)
                            selectedTheme = mode
                        },
                        onSignIn = { navController.navigate(ROUTE_AUTH) },
                        onSignOut = { container.authRepository.logout() },
                        onEditInterests = { navController.navigate("onboarding/interests") },
                        onEditVenues = { navController.navigate("onboarding/venues") },
                        onOpenYourEvents = { navController.navigate(ROUTE_YOUR_EVENTS) },
                        onOpenOrganizer = { navController.navigate(ROUTE_ORGANIZER) },
                        onOpenScanner = { navController.navigate(ROUTE_SCANNER) },
                        onOpenAdmin = { navController.navigate(ROUTE_ADMIN) },
                    )
                }
                composable(ROUTE_ORGANIZER) {
                    OrganizerScreen(
                        repository = container.organizerRepository,
                        session = session,
                        onSignIn = { navController.navigate(ROUTE_AUTH) },
                        onOpenEvent = { id -> navController.navigate("organizer_event/$id") },
                        currentLanguage = currentLanguage,
                        onLanguageSelected = { language ->
                            AppLocale.persist(context, language)
                            context.findActivity()?.recreate()
                        },
                        darkTheme = darkTheme,
                        onThemeSelected = { isDark ->
                            val mode = if (isDark) AppThemeMode.Dark else AppThemeMode.Light
                            AppTheme.persist(context, mode)
                            selectedTheme = mode
                        },
                    )
                }
                composable(ROUTE_ORGANIZER_EVENTS) {
                    OrganizerEventsScreen(
                        repository = container.organizerRepository,
                        onBack = { navController.popBackStack() },
                        onOpenEvent = { id -> navController.navigate("organizer_event/$id") },
                        onCreateEvent = { navController.navigate(ROUTE_ORGANIZER_EVENT_NEW) },
                    )
                }
                composable(
                    route = ROUTE_ORGANIZER_EVENT,
                    arguments = listOf(navArgument("id") { type = NavType.StringType }),
                ) { backStackEntry ->
                    val eventId = backStackEntry.arguments?.getString("id").orEmpty()
                    OrganizerEventScreen(
                        repository = container.organizerRepository,
                        eventId = eventId,
                        onBack = { navController.popBackStack() },
                        onEdit = { id -> navController.navigate("organizer_event_edit/$id") },
                        onGoToScanner = { navController.navigate("scanner/$eventId") },
                        currentLanguage = currentLanguage,
                        onLanguageSelected = { language ->
                            AppLocale.persist(context, language)
                            context.findActivity()?.recreate()
                        },
                        darkTheme = darkTheme,
                        onThemeSelected = { isDark ->
                            val mode = if (isDark) AppThemeMode.Dark else AppThemeMode.Light
                            AppTheme.persist(context, mode)
                            selectedTheme = mode
                        },
                        // The event no longer exists, so its screen must not
                        // stay on the back stack for a Back press to return to.
                        // This screen is also reachable from a public event
                        // page, where the organizer dashboard was never on the
                        // stack — popBackStack returns false there and would
                        // otherwise strand the user on a deleted event.
                        onDeleted = {
                            if (!navController.popBackStack(ROUTE_ORGANIZER, inclusive = false)) {
                                navController.popBackStack()
                            }
                        },
                    )
                }
                composable(ROUTE_ORGANIZER_EVENT_NEW) {
                    OrganizerEventFormScreen(
                        repository = container.organizerRepository,
                        eventId = null,
                        onBack = { navController.popBackStack() },
                        onSaved = { id ->
                            navController.navigate("organizer_event/$id") {
                                popUpTo(ROUTE_ORGANIZER_EVENT_NEW) { inclusive = true }
                            }
                        },
                    )
                }
                composable(
                    route = ROUTE_ORGANIZER_EVENT_EDIT,
                    arguments = listOf(navArgument("id") { type = NavType.StringType }),
                ) { backStackEntry ->
                    OrganizerEventFormScreen(
                        repository = container.organizerRepository,
                        eventId = backStackEntry.arguments?.getString("id").orEmpty(),
                        onBack = { navController.popBackStack() },
                        // Back to the event screen, which reloads and shows the
                        // saved values rather than a stale copy.
                        onSaved = { navController.popBackStack() },
                    )
                }
                composable(ROUTE_ORGANIZER_PAYOUTS) {
                    OrganizerPayoutsScreen(
                        repository = container.organizerRepository,
                        onBack = { navController.popBackStack() },
                    )
                }
                composable(ROUTE_SCANNER) {
                    ScannerScreen(
                        repository = container.scannerRepository,
                        session = session,
                        onSignIn = { navController.navigate(ROUTE_AUTH) },
                    )
                }
                composable(
                    route = ROUTE_EVENT_SCANNER,
                    arguments = listOf(navArgument("eventId") { type = NavType.StringType }),
                ) { backStackEntry ->
                    ScannerScreen(
                        repository = container.scannerRepository,
                        session = session,
                        onSignIn = { navController.navigate(ROUTE_AUTH) },
                        initialEventId = backStackEntry.arguments?.getString("eventId"),
                        onBack = { navController.popBackStack() },
                    )
                }
                composable(ROUTE_ADMIN) {
                    AdminScreen(
                        session = session,
                        onOpenWeb = { uriHandler.openUri(container.webUrl("/admin")) },
                    )
                }
                composable(ROUTE_AUTH) {
                    AuthScreen(
                        repository = container.authRepository,
                        googleWebClientId = container.googleWebClientId,
                        onAuthenticated = { registeredNewAccount ->
                            if (registeredNewAccount) {
                                // Fresh account → the two onboarding questions
                                // (categories + venues), replacing the auth screen.
                                navController.navigate("onboarding/full") {
                                    popUpTo(ROUTE_AUTH) { inclusive = true }
                                }
                            } else {
                                navController.popBackStack()
                            }
                        },
                    )
                }
                composable(
                    route = ROUTE_ONBOARDING,
                    arguments = listOf(navArgument("mode") { type = NavType.StringType }),
                ) { backStackEntry ->
                    val mode = when (backStackEntry.arguments?.getString("mode")) {
                        "interests" -> OnboardingMode.Interests
                        "venues" -> OnboardingMode.Venues
                        else -> OnboardingMode.Full
                    }
                    OnboardingScreen(
                        repository = container.preferencesRepository,
                        mode = mode,
                        onClose = { saved ->
                            if (saved) prefsVersion += 1
                            navController.popBackStack()
                        },
                    )
                }
            }
        }
    }
}
