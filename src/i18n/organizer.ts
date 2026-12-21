import type { Locale } from './config';
import { eventStatusLabel } from '@/lib/event-status';
import { FREE_TYPE_ORDER_LIMIT } from '@/lib/tickets/free-allowance';

// Every string the organizer console and the signed-in account area put on
// screen, in both languages. Kept out of the shared dictionaries (en.json /
// es.json) for the same reason as homeNav.ts: that file is owned by the
// parallel i18n chat, and these two areas are large enough to be worth their
// own namespace. The shape mirrors a dictionary namespace and can be folded in
// later.
//
// Server Components read it with getOrganizerCopy(await getLocale()); Client
// Components take the resolved `locale` as a prop and call it themselves, so
// nothing has to serialize the whole object across the boundary.

export type OrganizerCopy = {
  nav: {
    section: string;
    /** Label of the single button every console section now hides behind. */
    menu: string;
    dashboard: string;
    organization: string;
    events: string;
    scanner: string;
    payouts: string;
    myTickets: string;
    metaTitle: string;
  };
  dashboard: {
    title: string;
    settings: string;
    settingsLanguage: string;
    settingsTheme: string;
    openScanner: string;
    finance: string;
    ticketsSold: string;
    checkedIn: string;
    yourEvents: string;
    allEvents: string;
    noEvents: string;
  };
  events: {
    title: string;
    createEvent: string;
    empty: string;
    soldLine: (sold: number, capacity: number, checkedIn: number) => string;
  };
  event: {
    back: string;
    tabOverview: string;
    /** Label of the one menu the event actions live behind. */
    options: string;
    tabTickets: string;
    tabAccess: string;
    tabFinance: string;
    publicPage: string;
    /** Opens the public page as an outsider sees it, published or not. */
    previewPage: string;
    registrations: string;
    scanTickets: string;
    freeEvent: string;
    paidEvent: string;
    rejectedTitle: string;
    rejectedHint: string;
    archivedTitle: string;
    archivedFree: string;
    archivedPaid: string;
    ticketTypes: string;
    ticketsSold: string;
    checkedIn: string;
    revenue: string;
    organizerNet: string;
    scannerEnabled: string;
    scanner: string;
    /** Why the scanner is locked while the event sits in moderation. */
    scannerLocked: string;
    posterAlt: (title: string) => string;
    archiveTitle: string;
    completedOn: (when: string) => string;
    completedAutomatically: string;
    availableForPayout: (amount: string) => string;
    editEvent: string;
    editLocked: string;
    deleteTitle: string;
    deleteHint: string;
    /** Shown instead of `deleteHint` once the event has history behind it. */
    deleteRequestHint: string;
    deletePending: (when: string) => string;
    deleteDeclined: string;
  };
  eventTickets: {
    title: (event: string) => string;
    freeNote: string;
  };
  // The attendee list behind the two overview tiles, matching the app's
  // attendance dialog.
  attendance: {
    registrationsTitle: string;
    checkedInTitle: string;
    attendee: string;
    checkInStatus: string;
    checkedInYes: string;
    checkedInNo: string;
    empty: string;
    loading: string;
    loadMore: string;
    retry: string;
    failed: string;
    close: string;
  };
  access: {
    title: (event: string) => string;
    intro: string;
    staffEmail: string;
    granting: string;
    grant: string;
    empty: string;
    grantedOn: (date: string) => string;
    revoke: string;
    grantFailed: string;
    revokeFailed: string;
  };
  finance: {
    title: (event: string) => string;
    ticketsSold: string;
    checkedIn: string;
    grossRevenue: string;
    commission: string;
    netRevenue: string;
    paidOut: string;
    availableForPayout: string;
    pendingUntilCompleted: string;
    payout: string;
    noAvailableBalance: string;
    payoutsLocked: string;
    ledger: string;
    ledgerEmpty: string;
  };
  payoutRequest: {
    available: string;
    amount: string;
    notes: string;
    notesPlaceholder: string;
    requesting: string;
    request: string;
    requestFailed: string;
    cancel: string;
    cancelling: string;
    cancelFailed: string;
  };
  payouts: {
    title: string;
    grossRevenue: string;
    commission: string;
    netRevenue: string;
    pendingBalance: string;
    availableBalance: string;
    paidOut: string;
  };
  scanner: {
    noEvents: string;
    event: string;
    camera: string;
    lightOn: string;
    lightOff: string;
    startCamera: string;
    stopCamera: string;
    tallyCheckedIn: string;
    tallyRejected: string;
    cameraError: string;
    scanAnother: string;
    networkError: string;
    scanFailed: string;
  };
  myTickets: {
    title: string;
    empty: string;
    browseEvents: string;
  };
  ticketDetail: {
    back: string;
    qrDisabled: (status: string) => string;
    brightness: string;
    checkedInAt: (when: string) => string;
  };
  form: {
    createTitle: string;
    createIntro: string;
    name: string;
    namePlaceholder: string;
    description: string;
    filledIn: string;
    optional: string;
    shortDescription: string;
    shortDescriptionPlaceholder: string;
    fullDescription: string;
    fullDescriptionPlaceholder: string;
    category: string;
    schedule: string;
    scheduleSummary: string;
    starts: string;
    ends: string;
    place: string;
    address: string;
    addressPlaceholder: string;
    city: string;
    tickets: string;
    ticketsPaidSummary: string;
    ticketsFreeSummary: string;
    eventType: string;
    freeOption: string;
    paidOption: string;
    price: string;
    capacity: string;
    ticketTypesManagedElsewhere: string;
    picture: string;
    posterAdded: string;
    posterDefault: string;
    rules: string;
    houseRules: string;
    houseRulesPlaceholder: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    errNeedName: string;
    errNeedDates: string;
    errNeedPrice: string;
    errSaveFailed: string;
    uploadingPoster: string;
    publishing: string;
    publish: string;
    saving: string;
    saveChanges: string;
    saveDraft: string;
    publishNote: string;
    submitting: string;
    submitFailed: string;
    deleting: string;
    confirmDeleteBefore: string;
    confirmDeleteAfter: string;
    confirmDelete: string;
    cancel: string;
    deleteEvent: string;
    deleteFailed: string;
    deletionReason: string;
    requestDeletion: string;
    requestingDeletion: string;
    deletionRequested: string;
    requestDeleteFailed: string;
  };
  cover: {
    uploadLabel: string;
    uploadHint: string;
    urlLabel: string;
    urlHint: string;
    previewAlt: string;
    previewEmpty: string;
    uploading: string;
    uploaded: (name: string) => string;
    willBeUsed: string;
    defaultUsed: string;
    remove: string;
    errUpload: string;
    errType: string;
    errSize: string;
  };
  ticketTypes: {
    empty: string;
    free: string;
    soldLine: (sold: number, quantity: number) => string;
    perOrderMax: (limit: number) => string;
    changeStatus: (name: string) => string;
    locked: string;
    addTitle: string;
    name: string;
    price: string;
    descriptionOptional: string;
    quantity: string;
    perOrderLimit: string;
    salesStart: string;
    salesEnd: string;
    saving: string;
    add: string;
    requestFailed: string;
  };
  promotion: {
    title: (event: string) => string;
    outcomeSuccess: string;
    outcomeCancelled: string;
    notPublishedYet: string;
    currentStatus: string;
    placements: string;
    placementNote: (note: string) => string;
    orders: string;
    tilePlacementItem: string;
    promoServiceItem: string;
    hoursSuffix: (hours: number) => string;
    discountSuffix: (pct: number) => string;
    homepageTile: string;
    tileIntro: string;
    noTile: string;
    servicesOnly: string;
    perHour: (amount: string) => string;
    date: string;
    startHour: string;
    duration: string;
    durations: Record<number, string>;
    slotAvailable: string;
    slotTaken: string;
    promoServices: string;
    promoServicesIntro: string;
    total: string;
    redirecting: string;
    payWithStripe: string;
    quoteFailed: string;
    checkoutFailed: string;
  };
  // The organization page an organizer publishes under, its blue-check
  // application, and the public /organizations/<slug> page. The public strings
  // live here rather than in the shared dictionaries because the whole feature
  // reads as one screen flow and the dictionaries are owned by the i18n chat.
  organization: {
    metaTitle: string;
    title: string;
    intro: string;
    createTitle: string;
    createIntro: string;
    name: string;
    namePlaceholder: string;
    description: string;
    descriptionPlaceholder: string;
    city: string;
    website: string;
    contactEmail: string;
    contactPhone: string;
    logoUrl: string;
    logoHint: string;
    coverImage: string;
    create: string;
    creating: string;
    save: string;
    saving: string;
    saved: string;
    saveFailed: string;
    publicPage: string;
    publishingAs: (name: string) => string;
    upcomingEvents: string;
    noEvents: string;
    badgeVerified: string;
    badgePending: string;
    badgeApply: string;
    verification: {
      dialogTitle: string;
      dialogIntro: string;
      fullName: string;
      fullNamePlaceholder: string;
      message: string;
      messagePlaceholder: string;
      contactEmail: string;
      contactPhone: string;
      document: string;
      documentHint: string;
      documentUploading: string;
      documentRemove: string;
      documentFailed: string;
      submit: string;
      submitting: string;
      submitFailed: string;
      cancel: string;
      pendingNotice: string;
      verifiedNotice: string;
      rejectedNotice: string;
      adminNotes: string;
      submittedOn: (date: string) => string;
    };
  };
};

const es: OrganizerCopy = {
  nav: {
    section: 'Organizador',
    menu: 'Menú del organizador',
    dashboard: 'Panel',
    organization: 'Mis organizaciones',
    events: 'Eventos',
    scanner: 'Escáner',
    payouts: 'Finanzas',
    myTickets: 'Mis entradas',
    metaTitle: 'Organizador',
  },
  dashboard: {
    title: 'Panel del organizador',
    settings: 'Ajustes',
    settingsLanguage: 'Idioma',
    settingsTheme: 'Tema',
    openScanner: 'Escáner',
    finance: 'Finanzas',
    ticketsSold: 'Entradas vendidas',
    checkedIn: 'Validadas',
    yourEvents: 'Tus eventos',
    allEvents: 'Todos los eventos →',
    noEvents: 'Aún no tienes eventos. Crea el primero para empezar a vender entradas.',
  },
  events: {
    title: 'Tus eventos',
    createEvent: 'Crear evento',
    empty: 'Aún no tienes eventos.',
    soldLine: (sold, capacity, checkedIn) => `${sold}/${capacity} vendidas · ${checkedIn} validadas`,
  },
  event: {
    back: 'Volver',
    tabOverview: 'Resumen',
    options: 'Opciones',
    tabTickets: 'Entradas',
    tabAccess: 'Acceso al escáner',
    tabFinance: 'Finanzas',
    publicPage: 'Página pública ↗',
    previewPage: 'Vista previa ↗',
    registrations: 'Inscripciones',
    scanTickets: 'Escanear entradas',
    freeEvent: 'Evento gratuito',
    paidEvent: 'Evento de pago',
    rejectedTitle: 'Rechazado por moderación',
    rejectedHint: 'Corrige los problemas y vuelve a enviarlo.',
    archivedTitle: 'Registro de evento archivado',
    archivedFree:
      'Se conservan el afiche, las inscripciones, el conteo de validaciones y el historial de escaneos de este evento.',
    archivedPaid:
      'Se conservan el afiche, las ventas de entradas, el conteo de validaciones, los ingresos y donaciones, el libro contable, los escaneos y el historial de pagos de este evento.',
    ticketTypes: 'Tipos de entrada',
    ticketsSold: 'Entradas vendidas',
    checkedIn: 'Validadas',
    revenue: 'Ingresos / donaciones',
    organizerNet: 'Neto del organizador',
    scannerEnabled: 'Activado',
    scanner: 'Escáner',
    scannerLocked: 'Espera la verificación del evento',
    posterAlt: (title) => `Afiche de ${title}`,
    archiveTitle: 'Archivo del evento',
    completedOn: (when) => `Completado ${when}.`,
    completedAutomatically: 'Se completa automáticamente cuando termina el evento.',
    availableForPayout: (amount) => `Disponible para pago: ${amount}`,
    editEvent: 'Editar evento',
    editLocked: 'La edición se bloquea después de enviar el evento a moderación.',
    deleteTitle: 'Eliminar evento',
    deleteHint:
      'Elimina el evento y sus tipos de entrada de forma definitiva. Esta acción no se puede deshacer.',
    deleteRequestHint:
      'Este evento tiene entradas, órdenes o promoción pagada asociadas, así que su registro es contable: un administrador debe aprobar la eliminación. Cuéntanos por qué y le pasamos la solicitud.',
    deletePending: (when) =>
      `Solicitud enviada el ${when}. Un administrador la revisará; te avisamos con su respuesta.`,
    deleteDeclined: 'Un administrador denegó la última solicitud de eliminación:',
  },
  eventTickets: {
    title: (event) => `Entradas — ${event}`,
    freeNote:
      'Este es un evento gratuito: todos los tipos de entrada son gratis. Los asistentes igual reciben entradas con QR y el check-in funciona normalmente.',
  },
  attendance: {
    registrationsTitle: 'Inscripciones',
    checkedInTitle: 'Validadas',
    attendee: 'Asistente',
    checkInStatus: 'Check-in',
    checkedInYes: 'Validada',
    checkedInNo: 'Sin validar',
    empty: 'Aún no hay asistentes.',
    loading: 'Cargando…',
    loadMore: 'Cargar más',
    retry: 'Reintentar',
    failed: 'No se pudo cargar la lista.',
    close: 'Cerrar',
  },
  access: {
    title: (event) => `Acceso al escáner — ${event}`,
    intro:
      'Da acceso al personal de puerta por correo. Inician sesión con ese correo y solo pueden escanear entradas de este evento. Si todavía no tienen cuenta, la invitación se vincula automáticamente la primera vez que abren el escáner.',
    staffEmail: 'Correo del personal',
    granting: 'Otorgando…',
    grant: 'Dar acceso al escáner',
    empty: 'Aún no se ha dado acceso al escáner.',
    grantedOn: (date) => `Otorgado el ${date}`,
    revoke: 'Revocar',
    grantFailed: 'No se pudo dar el acceso.',
    revokeFailed: 'No se pudo revocar el acceso.',
  },
  finance: {
    title: (event) => `Finanzas — ${event}`,
    ticketsSold: 'Entradas vendidas',
    checkedIn: 'Validadas',
    grossRevenue: 'Ingresos brutos',
    commission: 'Comisión (10%)',
    netRevenue: 'Ingresos netos',
    paidOut: 'Pagado',
    availableForPayout: 'Disponible para pago',
    pendingUntilCompleted: 'Pendiente (hasta completar)',
    payout: 'Pago',
    noAvailableBalance: 'No hay saldo disponible para este evento.',
    payoutsLocked:
      'Los pagos se habilitan cuando DondeGO marca el evento como completado. Hasta entonces, los ingresos netos quedan en el saldo pendiente.',
    ledger: 'Libro contable (1 token = 1 CLP)',
    ledgerEmpty: 'Aún no hay movimientos.',
  },
  payoutRequest: {
    available: 'Disponible:',
    amount: 'Monto (CLP)',
    notes: 'Notas (opcional)',
    notesPlaceholder: 'Datos bancarios, etc.',
    requesting: 'Solicitando…',
    request: 'Solicitar pago',
    requestFailed: 'No se pudo crear la solicitud de pago.',
    cancel: 'Cancelar',
    cancelling: 'Cancelando…',
    cancelFailed: 'No se pudo cancelar el pago.',
  },
  payouts: {
    title: 'Finanzas',
    grossRevenue: 'Ingresos brutos',
    commission: 'Comisión DondeGO (10%)',
    netRevenue: 'Ingresos netos',
    pendingBalance: 'Saldo pendiente',
    availableBalance: 'Saldo disponible',
    paidOut: 'Pagado',
  },
  scanner: {
    noEvents:
      'No hay eventos disponibles para escanear. Puedes escanear los eventos que organizas y aquellos donde te dieron acceso como personal.',
    event: 'Evento',
    camera: 'Cámara',
    lightOn: 'Encender luz',
    lightOff: 'Apagar luz',
    startCamera: 'Iniciar cámara',
    stopCamera: 'Detener cámara',
    tallyCheckedIn: 'Validadas',
    tallyRejected: 'Rechazadas',
    cameraError:
      'No se pudo acceder a la cámara. Permite el acceso a la cámara e inténtalo de nuevo.',
    scanAnother: 'Escanear otra',
    networkError: 'Error de red — inténtalo de nuevo.',
    scanFailed: 'Falló el escaneo.',
  },
  myTickets: {
    title: 'Tus entradas',
    empty: 'Aún no tienes entradas.',
    browseEvents: 'Explorar eventos',
  },
  ticketDetail: {
    back: '← Mis entradas',
    qrDisabled: (status) => `Esta entrada está ${status} — el código QR está desactivado.`,
    brightness: 'Sube el brillo de la pantalla antes de llegar a la puerta.',
    checkedInAt: (when) => `Check-in realizado ${when}`,
  },
  form: {
    createTitle: 'Crear evento',
    createIntro:
      'Con el nombre basta para publicar. Añade descripción, horario, entradas, un afiche o reglas del lugar si los tienes — cada bloque es opcional y puedes completarlo más tarde.',
    name: 'Nombre del evento',
    namePlaceholder: 'ej. Noche de jazz en Bellavista',
    description: 'Descripción',
    filledIn: 'Completado',
    optional: 'Opcional',
    shortDescription: 'Descripción corta',
    shortDescriptionPlaceholder: 'Una línea para los listados',
    fullDescription: 'Descripción completa',
    fullDescriptionPlaceholder: 'Qué pasa, quién se presenta, qué esperar',
    category: 'Categoría',
    schedule: 'Horario',
    scheduleSummary: 'Mañana a las 20:00 si no lo cambias',
    starts: 'Comienza',
    ends: 'Termina',
    place: 'Lugar',
    address: 'Dirección',
    addressPlaceholder: 'Calle y número, o el nombre del lugar',
    city: 'Ciudad',
    tickets: 'Entradas',
    ticketsPaidSummary: 'De pago — define un precio',
    ticketsFreeSummary: 'Entrada libre, entradas con QR por correo',
    eventType: 'Tipo de evento',
    freeOption: 'Entradas gratis',
    paidOption: 'Entradas de pago',
    price: 'Precio (CLP)',
    capacity: 'Aforo',
    ticketTypesManagedElsewhere:
      'Los tipos de entrada se gestionan en la página de Entradas del evento.',
    picture: 'Imagen',
    posterAdded: 'Afiche añadido',
    posterDefault: 'Afiche negro con el nombre',
    rules: 'Reglas',
    houseRules: 'Reglas del lugar',
    houseRulesPlaceholder: 'Edad mínima, código de vestimenta, qué no traer…',
    contactName: 'Nombre de contacto',
    contactEmail: 'Correo de contacto',
    contactPhone: 'Teléfono de contacto',
    errNeedName: 'Ponle un nombre al evento.',
    errNeedDates: 'Elige una fecha de inicio y una de término.',
    errNeedPrice: 'Un evento de pago necesita un precio — abre el bloque Entradas.',
    errSaveFailed: 'No se pudo guardar el evento.',
    uploadingPoster: 'Subiendo afiche…',
    publishing: 'Publicando…',
    publish: 'Publicar',
    saving: 'Guardando…',
    saveChanges: 'Guardar cambios',
    saveDraft: 'Guardar como borrador',
    publishNote:
      'Al publicar, el evento se envía a moderación. Todo lo que omitiste se puede añadir después.',
    submitting: 'Enviando…',
    submitFailed: 'No se pudo enviar el evento.',
    deleting: 'Eliminando…',
    confirmDeleteBefore: '¿Eliminar ',
    confirmDeleteAfter: ' de forma definitiva?',
    confirmDelete: 'Sí, eliminar',
    cancel: 'Cancelar',
    deleteEvent: 'Eliminar evento',
    deleteFailed: 'No se pudo eliminar el evento.',
    deletionReason: 'Motivo para el administrador (opcional)',
    requestDeletion: 'Solicitar eliminación',
    requestingDeletion: 'Enviando…',
    deletionRequested: 'Solicitud enviada. Un administrador la revisará.',
    requestDeleteFailed: 'No se pudo enviar la solicitud.',
  },
  cover: {
    uploadLabel: 'Subir imagen del afiche',
    uploadHint: 'JPG, PNG, WebP o GIF. Tamaño máximo: 5 MB.',
    urlLabel: 'URL de la imagen de portada',
    urlHint: 'Opcional. Pega la URL de una imagen alojada, o sube un archivo arriba.',
    previewAlt: 'Vista previa de la portada',
    previewEmpty: 'Vista previa del afiche',
    uploading: 'Subiendo imagen del afiche…',
    uploaded: (name) => `Subido: ${name}`,
    willBeUsed: 'Esta imagen se usará como afiche del evento.',
    defaultUsed: 'Si lo dejas en blanco se usará una imagen por defecto.',
    remove: 'Quitar imagen',
    errUpload: 'No se pudo subir la imagen del afiche.',
    errType: 'Elige un archivo de imagen.',
    errSize: 'La imagen del afiche debe pesar 5 MB o menos.',
  },
  ticketTypes: {
    empty: 'Aún no hay tipos de entrada — añade uno abajo.',
    free: 'Gratis',
    soldLine: (sold, quantity) => `${sold}/${quantity} vendidas`,
    perOrderMax: (limit) => ` · máx ${limit} por orden`,
    changeStatus: (name) => `Cambiar el estado de ${name}`,
    locked: 'La edición de entradas se bloquea después de enviar el evento a moderación.',
    addTitle: 'Añadir tipo de entrada',
    name: 'Nombre',
    price: 'Precio (CLP)',
    descriptionOptional: 'Descripción (opcional)',
    quantity: 'Cantidad',
    perOrderLimit: `Límite por orden (entradas gratis: ${FREE_TYPE_ORDER_LIMIT} si lo dejas vacío)`,
    salesStart: 'Inicio de ventas (opcional)',
    salesEnd: 'Fin de ventas (opcional)',
    saving: 'Guardando…',
    add: 'Añadir tipo de entrada',
    requestFailed: 'La solicitud falló.',
  },
  promotion: {
    title: (event) => `Promoción — ${event}`,
    outcomeSuccess:
      'Pago recibido (o en proceso). Tu promoción pasa a moderación de DondeGO y aparece más abajo en cuanto el proveedor de pagos la confirme.',
    outcomeCancelled: 'El pago fue cancelado. No se cobró nada.',
    notPublishedYet: 'La promoción está disponible una vez que el evento esté publicado.',
    currentStatus: 'Estado actual:',
    placements: 'Ubicaciones en portada',
    placementNote: (note) => `Nota: ${note}`,
    orders: 'Órdenes de promoción',
    tilePlacementItem: 'Bloque en la portada',
    promoServiceItem: 'Servicio promocional',
    hoursSuffix: (hours) => `${hours} h`,
    discountSuffix: (pct) => ` (−${pct}%)`,
    homepageTile: 'Bloque de portada',
    tileIntro:
      '7 espacios publicitarios en la portada de DondeGO. El precio es por hora; las reservas más largas tienen descuento (12 h −10%, 24 h −15%, 48 h −25%, 1 semana −40%). Las ubicaciones se activan tras el pago y la aprobación del administrador.',
    noTile: 'Sin bloque',
    servicesOnly: 'Solo servicios',
    perHour: (amount) => `${amount}/hora`,
    date: 'Fecha',
    startHour: 'Hora de inicio',
    duration: 'Duración',
    durations: {
      1: '1 hora',
      3: '3 horas',
      6: '6 horas',
      12: '12 horas (−10%)',
      24: '24 horas (−15%)',
      48: '48 horas (−25%)',
      168: '1 semana (−40%)',
    },
    slotAvailable: 'Espacio disponible ·',
    slotTaken:
      'Este bloque ya está reservado en un periodo que se superpone. Elige otro horario u otro bloque.',
    promoServices: 'Servicios promocionales',
    promoServicesIntro: 'Extras opcionales, moderados por DondeGO después del pago.',
    total: 'Total',
    redirecting: 'Redirigiendo…',
    payWithStripe: 'Pagar con Stripe',
    quoteFailed: 'No se pudo calcular el precio.',
    checkoutFailed: 'No se pudo iniciar el pago.',
  },
  organization: {
    metaTitle: 'Mi organización',
    title: 'Mi organización',
    intro:
      'Publica tus eventos a nombre de tu teatro, sala o productora. Tu página es pública y reúne todos tus eventos en un solo lugar.',
    createTitle: 'Crea tu página de organización',
    createIntro:
      'Cuéntanos a quién representas. Podrás editar estos datos cuando quieras; el enlace público se genera a partir del nombre.',
    name: 'Nombre de la organización',
    namePlaceholder: 'Teatro Municipal de Santiago',
    description: 'Descripción',
    descriptionPlaceholder: '¿Qué hace tu organización? ¿Qué tipo de eventos produce?',
    city: 'Ciudad',
    website: 'Sitio web',
    contactEmail: 'Correo de contacto',
    contactPhone: 'Teléfono de contacto',
    logoUrl: 'Logo',
    logoHint: 'Sube una imagen o pega un enlace. Se muestra junto al nombre.',
    coverImage: 'Portada',
    create: 'Crear página',
    creating: 'Creando…',
    save: 'Guardar cambios',
    saving: 'Guardando…',
    saved: 'Cambios guardados.',
    saveFailed: 'No se pudieron guardar los cambios.',
    publicPage: 'Ver página pública',
    publishingAs: (name) => `Tus eventos se publican como ${name}.`,
    upcomingEvents: 'Próximos eventos',
    noEvents: 'Todavía no hay eventos publicados.',
    badgeVerified: 'Organización verificada',
    badgePending: 'Verificación en revisión',
    badgeApply: 'Solicitar verificación',
    verification: {
      dialogTitle: 'Solicitar verificación',
      dialogIntro:
        'Un administrador de DondeGO revisará tu solicitud. Cuéntanos quién eres y cómo te relacionas con la organización que representas.',
      fullName: 'Nombre y apellidos',
      fullNamePlaceholder: 'María González Pérez',
      message: 'Mensaje',
      messagePlaceholder:
        'Soy la directora de producción del Teatro Municipal y gestiono la programación desde 2021…',
      contactEmail: 'Correo de contacto',
      contactPhone: 'Teléfono (opcional)',
      document: 'Documento de respaldo (opcional)',
      documentHint:
        'PDF o imagen de hasta 8 MB: carta de la organización, credencial o cualquier documento que acredite tu vínculo. Solo lo ven los administradores.',
      documentUploading: 'Subiendo…',
      documentRemove: 'Quitar',
      documentFailed: 'No se pudo subir el documento.',
      submit: 'Enviar solicitud',
      submitting: 'Enviando…',
      submitFailed: 'No se pudo enviar la solicitud.',
      cancel: 'Cancelar',
      pendingNotice: 'Tu solicitud está en revisión. Te avisaremos cuando haya una respuesta.',
      verifiedNotice: 'Tu organización está verificada.',
      rejectedNotice: 'Tu solicitud fue rechazada. Puedes corregir los datos y volver a enviarla.',
      adminNotes: 'Comentario del administrador',
      submittedOn: (date) => `Enviada el ${date}`,
    },
  },
};

const en: OrganizerCopy = {
  nav: {
    section: 'Organizer',
    menu: 'Organizer menu',
    dashboard: 'Dashboard',
    organization: 'My organizations',
    events: 'Events',
    scanner: 'Scanner',
    payouts: 'Finance',
    myTickets: 'My tickets',
    metaTitle: 'Organizer',
  },
  dashboard: {
    title: 'Organizer dashboard',
    settings: 'Settings',
    settingsLanguage: 'Language',
    settingsTheme: 'Theme',
    openScanner: 'Scanner',
    finance: 'Finance',
    ticketsSold: 'Tickets sold',
    checkedIn: 'Checked in',
    yourEvents: 'Your events',
    allEvents: 'All events →',
    noEvents: 'No events yet. Create your first event to start selling tickets.',
  },
  events: {
    title: 'Your events',
    createEvent: 'Create event',
    empty: 'You don’t have any events yet.',
    soldLine: (sold, capacity, checkedIn) => `${sold}/${capacity} sold · ${checkedIn} checked in`,
  },
  event: {
    back: 'Back',
    tabOverview: 'Overview',
    options: 'Options',
    tabTickets: 'Tickets',
    tabAccess: 'Scanner access',
    tabFinance: 'Finance',
    publicPage: 'Public page ↗',
    previewPage: 'Preview ↗',
    registrations: 'Registrations',
    scanTickets: 'Scan tickets',
    freeEvent: 'Free event',
    paidEvent: 'Paid event',
    rejectedTitle: 'Rejected by moderation',
    rejectedHint: 'Fix the issues and submit again.',
    archivedTitle: 'Archived event record',
    archivedFree:
      'The poster, ticket registrations, check-in count and scan history are preserved for this event.',
    archivedPaid:
      'The poster, ticket sales, check-in count, revenue/donations, ledger, scans and payout history are preserved for this event.',
    ticketTypes: 'Ticket types',
    ticketsSold: 'Tickets sold',
    checkedIn: 'Checked in',
    revenue: 'Revenue / donations',
    organizerNet: 'Organizer net',
    scannerEnabled: 'Enabled',
    scanner: 'Scanner',
    scannerLocked: 'Wait for the event to be verified',
    posterAlt: (title) => `${title} poster`,
    archiveTitle: 'Event archive',
    completedOn: (when) => `Completed ${when}.`,
    completedAutomatically: 'Completed automatically after the event ends.',
    availableForPayout: (amount) => `Available for payout: ${amount}`,
    editEvent: 'Edit event',
    editLocked: 'Editing is locked after the event is sent to moderation.',
    deleteTitle: 'Delete event',
    deleteHint: 'Removes the event and its ticket types for good. This cannot be undone.',
    deleteRequestHint:
      'This event has tickets, orders or paid promotion attached, so its record is an accounting one: an admin has to approve the deletion. Tell us why and we will pass the request on.',
    deletePending: (when) =>
      `Request sent on ${when}. An admin will review it and you will hear back with their answer.`,
    deleteDeclined: 'An admin declined the last deletion request:',
  },
  eventTickets: {
    title: (event) => `Tickets — ${event}`,
    freeNote:
      'This is a free event: every ticket type is free. Attendees still get QR tickets and check-in works normally.',
  },
  attendance: {
    registrationsTitle: 'Registrations',
    checkedInTitle: 'Checked in',
    attendee: 'Attendee',
    checkInStatus: 'Check-in',
    checkedInYes: 'Checked in',
    checkedInNo: 'Not checked in',
    empty: 'No attendees yet.',
    loading: 'Loading…',
    loadMore: 'Load more',
    retry: 'Retry',
    failed: 'Could not load the list.',
    close: 'Close',
  },
  access: {
    title: (event) => `Scanner access — ${event}`,
    intro:
      'Grant door staff access by email. They log in with that email and can scan tickets for this event only. If they don’t have an account yet, the invitation links automatically when they first open the scanner.',
    staffEmail: 'Staff email',
    granting: 'Granting…',
    grant: 'Grant scanner access',
    empty: 'No scanner access granted yet.',
    grantedOn: (date) => `Granted ${date}`,
    revoke: 'Revoke',
    grantFailed: 'Could not grant access.',
    revokeFailed: 'Could not revoke access.',
  },
  finance: {
    title: (event) => `Finance — ${event}`,
    ticketsSold: 'Tickets sold',
    checkedIn: 'Checked in',
    grossRevenue: 'Gross revenue',
    commission: 'Commission (10%)',
    netRevenue: 'Net revenue',
    paidOut: 'Paid out',
    availableForPayout: 'Available for payout',
    pendingUntilCompleted: 'Pending (until completed)',
    payout: 'Payout',
    noAvailableBalance: 'No available balance for this event.',
    payoutsLocked:
      'Payouts unlock after the event is marked completed by DondeGO. Until then the net revenue stays in the pending balance.',
    ledger: 'Ledger (1 token = 1 CLP)',
    ledgerEmpty: 'No ledger entries yet.',
  },
  payoutRequest: {
    available: 'Available:',
    amount: 'Amount (CLP)',
    notes: 'Notes (optional)',
    notesPlaceholder: 'Bank details, etc.',
    requesting: 'Requesting…',
    request: 'Request payout',
    requestFailed: 'Could not create the payout request.',
    cancel: 'Cancel',
    cancelling: 'Cancelling…',
    cancelFailed: 'Could not cancel the payout.',
  },
  payouts: {
    title: 'Finance',
    grossRevenue: 'Gross revenue',
    commission: 'DondeGO commission (10%)',
    netRevenue: 'Net revenue',
    pendingBalance: 'Pending balance',
    availableBalance: 'Available balance',
    paidOut: 'Paid out',
  },
  scanner: {
    noEvents:
      'No events available for scanning. You can scan events you organize or events where you were granted staff access.',
    event: 'Event',
    camera: 'Camera',
    lightOn: 'Light on',
    lightOff: 'Light off',
    startCamera: 'Start camera',
    stopCamera: 'Stop camera',
    tallyCheckedIn: 'Checked in',
    tallyRejected: 'Rejected',
    cameraError:
      'Could not access the camera. Allow camera permission and try again.',
    scanAnother: 'Scan another',
    networkError: 'Network error — try again.',
    scanFailed: 'Scan failed.',
  },
  myTickets: {
    title: 'Your tickets',
    empty: 'You don’t have any tickets yet.',
    browseEvents: 'Browse events',
  },
  ticketDetail: {
    back: '← My tickets',
    qrDisabled: (status) => `This ticket is ${status} — the QR code is disabled.`,
    brightness: 'Turn your screen brightness up before you reach the door.',
    checkedInAt: (when) => `Checked in at ${when}`,
  },
  form: {
    createTitle: 'Create event',
    createIntro:
      'The name is enough to publish. Add a description, schedule, tickets, a poster or house rules if you have them — each block is optional, and you can fill them in later.',
    name: 'Name of the event',
    namePlaceholder: 'e.g. Noche de jazz en Bellavista',
    description: 'Description',
    filledIn: 'Filled in',
    optional: 'Optional',
    shortDescription: 'Short description',
    shortDescriptionPlaceholder: 'One line for listings',
    fullDescription: 'Full description',
    fullDescriptionPlaceholder: 'What happens, who is playing, what to expect',
    category: 'Category',
    schedule: 'Schedule',
    scheduleSummary: 'Tomorrow 20:00 unless you change it',
    starts: 'Starts',
    ends: 'Ends',
    place: 'Place',
    address: 'Address',
    addressPlaceholder: 'Street and number, or the venue name',
    city: 'City',
    tickets: 'Tickets',
    ticketsPaidSummary: 'Paid — set a price',
    ticketsFreeSummary: 'Free entry, QR tickets by email',
    eventType: 'Event type',
    freeOption: 'Free tickets',
    paidOption: 'Paid tickets',
    price: 'Price (CLP)',
    capacity: 'Capacity',
    ticketTypesManagedElsewhere: 'Ticket types are managed on the event’s Tickets page.',
    picture: 'Picture',
    posterAdded: 'Poster added',
    posterDefault: 'Black poster with the name',
    rules: 'Rules',
    houseRules: 'House rules',
    houseRulesPlaceholder: 'Age limits, dress code, what not to bring…',
    contactName: 'Contact name',
    contactEmail: 'Contact email',
    contactPhone: 'Contact phone',
    errNeedName: 'Give the event a name.',
    errNeedDates: 'Pick a start and an end date.',
    errNeedPrice: 'A paid event needs a ticket price — open the Tickets block.',
    errSaveFailed: 'Could not save the event.',
    uploadingPoster: 'Uploading poster…',
    publishing: 'Publishing…',
    publish: 'Publish',
    saving: 'Saving…',
    saveChanges: 'Save changes',
    saveDraft: 'Save as draft',
    publishNote:
      'Publishing sends the event to moderation. Everything you skipped can be added afterwards.',
    submitting: 'Submitting…',
    submitFailed: 'Could not submit the event.',
    deleting: 'Deleting…',
    confirmDeleteBefore: 'Delete ',
    confirmDeleteAfter: ' permanently?',
    confirmDelete: 'Yes, delete',
    cancel: 'Cancel',
    deleteEvent: 'Delete event',
    deleteFailed: 'Could not delete the event.',
    deletionReason: 'Reason for the admin (optional)',
    requestDeletion: 'Request deletion',
    requestingDeletion: 'Sending…',
    deletionRequested: 'Request sent. An admin will review it.',
    requestDeleteFailed: 'Could not send the request.',
  },
  cover: {
    uploadLabel: 'Upload poster image',
    uploadHint: 'JPG, PNG, WebP, or GIF. Maximum size: 5 MB.',
    urlLabel: 'Cover image URL',
    urlHint: 'Optional. Paste a hosted image URL, or upload a file above.',
    previewAlt: 'Cover preview',
    previewEmpty: 'Poster preview',
    uploading: 'Uploading poster image…',
    uploaded: (name) => `Uploaded: ${name}`,
    willBeUsed: 'This image will be used as the event poster.',
    defaultUsed: 'A default image will be used if left blank.',
    remove: 'Remove image',
    errUpload: 'Could not upload poster image.',
    errType: 'Choose an image file.',
    errSize: 'Poster image must be 5 MB or smaller.',
  },
  ticketTypes: {
    empty: 'No ticket types yet — add one below.',
    free: 'Free',
    soldLine: (sold, quantity) => `${sold}/${quantity} sold`,
    perOrderMax: (limit) => ` · max ${limit}/order`,
    changeStatus: (name) => `Change status of ${name}`,
    locked: 'Ticket editing is locked after the event is sent to moderation.',
    addTitle: 'Add ticket type',
    name: 'Name',
    price: 'Price (CLP)',
    descriptionOptional: 'Description (optional)',
    quantity: 'Quantity',
    perOrderLimit: `Per-order limit (free tickets: ${FREE_TYPE_ORDER_LIMIT} if left empty)`,
    salesStart: 'Sales start (optional)',
    salesEnd: 'Sales end (optional)',
    saving: 'Saving…',
    add: 'Add ticket type',
    requestFailed: 'Request failed.',
  },
  promotion: {
    title: (event) => `Promotion — ${event}`,
    outcomeSuccess:
      'Payment received (or processing). Your promotion goes to DondeGO moderation and appears below once confirmed by the payment provider.',
    outcomeCancelled: 'Payment was cancelled. Nothing was charged.',
    notPublishedYet: 'Promotion is available once the event is published.',
    currentStatus: 'Current status:',
    placements: 'Tile placements',
    placementNote: (note) => `Note: ${note}`,
    orders: 'Promotion orders',
    tilePlacementItem: 'Homepage tile placement',
    promoServiceItem: 'Promo service',
    hoursSuffix: (hours) => `${hours}h`,
    discountSuffix: (pct) => ` (−${pct}%)`,
    homepageTile: 'Homepage tile',
    tileIntro:
      '7 ad slots on the DondeGO homepage. Price is per hour; longer bookings get discounts (12h −10%, 24h −15%, 48h −25%, 1 week −40%). Placements go live after payment and admin approval.',
    noTile: 'No tile',
    servicesOnly: 'Services only',
    perHour: (amount) => `${amount}/hour`,
    date: 'Date',
    startHour: 'Start hour',
    duration: 'Duration',
    durations: {
      1: '1 hour',
      3: '3 hours',
      6: '6 hours',
      12: '12 hours (−10%)',
      24: '24 hours (−15%)',
      48: '48 hours (−25%)',
      168: '1 week (−40%)',
    },
    slotAvailable: 'Slot available ·',
    slotTaken: 'This tile is already booked for an overlapping period. Pick another slot or tile.',
    promoServices: 'Promo services',
    promoServicesIntro: 'Optional extras, moderated by DondeGO after payment.',
    total: 'Total',
    redirecting: 'Redirecting…',
    payWithStripe: 'Pay with Stripe',
    quoteFailed: 'Quote failed.',
    checkoutFailed: 'Checkout failed.',
  },
  organization: {
    metaTitle: 'My organization',
    title: 'My organization',
    intro:
      'Publish your events under your theater, venue, or production company. Your page is public and gathers all of your events in one place.',
    createTitle: 'Create your organization page',
    createIntro:
      'Tell us who you represent. You can edit these details at any time; the public link is generated from the name.',
    name: 'Organization name',
    namePlaceholder: 'Teatro Municipal de Santiago',
    description: 'Description',
    descriptionPlaceholder: 'What does your organization do? What kind of events does it produce?',
    city: 'City',
    website: 'Website',
    contactEmail: 'Contact email',
    contactPhone: 'Contact phone',
    logoUrl: 'Logo',
    logoHint: 'Upload an image or paste a link. It appears next to the name.',
    coverImage: 'Cover image',
    create: 'Create page',
    creating: 'Creating…',
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Changes saved.',
    saveFailed: 'Could not save your changes.',
    publicPage: 'View public page',
    publishingAs: (name) => `Your events are published as ${name}.`,
    upcomingEvents: 'Upcoming events',
    noEvents: 'No published events yet.',
    badgeVerified: 'Verified organization',
    badgePending: 'Verification under review',
    badgeApply: 'Request verification',
    verification: {
      dialogTitle: 'Request verification',
      dialogIntro:
        'A DondeGO administrator will review your request. Tell us who you are and how you are connected to the organization you represent.',
      fullName: 'Full name',
      fullNamePlaceholder: 'María González Pérez',
      message: 'Message',
      messagePlaceholder:
        'I am the production director at Teatro Municipal and have managed its programming since 2021…',
      contactEmail: 'Contact email',
      contactPhone: 'Phone (optional)',
      document: 'Supporting document (optional)',
      documentHint:
        'PDF or image up to 8 MB: a letter from the organization, a staff credential, or anything proving your connection. Only administrators can see it.',
      documentUploading: 'Uploading…',
      documentRemove: 'Remove',
      documentFailed: 'Could not upload the document.',
      submit: 'Send request',
      submitting: 'Sending…',
      submitFailed: 'Could not send the request.',
      cancel: 'Cancel',
      pendingNotice: 'Your request is under review. We will let you know when there is an answer.',
      verifiedNotice: 'Your organization is verified.',
      rejectedNotice: 'Your request was rejected. You can fix the details and send it again.',
      adminNotes: 'Administrator note',
      submittedOn: (date) => `Sent on ${date}`,
    },
  },
};

const copy: Record<Locale, OrganizerCopy> = { es, en };

export function getOrganizerCopy(locale: Locale): OrganizerCopy {
  return copy[locale] ?? copy.es;
}

// Statuses that are not event statuses: ticket, ticket type, payout request,
// promotion order/item, tile placement and scanner-access rows all land in the
// same badge. Gender follows the usual subject — entrada, solicitud, orden and
// ubicación are feminine, so the feminine form reads correctly far more often
// than not.
const GENERIC_STATUS_LABELS: Record<Locale, Record<string, string>> = {
  es: {
    DRAFT: 'Borrador',
    ACTIVE: 'Activa',
    PAUSED: 'En pausa',
    SOLD_OUT: 'Agotada',
    ARCHIVED: 'Archivada',
    ISSUED: 'Emitida',
    CHECKED_IN: 'Validada',
    CANCELLED: 'Cancelada',
    REFUNDED: 'Reembolsada',
    EXPIRED: 'Vencida',
    INVALIDATED: 'Anulada',
    INVITED: 'Invitado',
    REVOKED: 'Revocado',
    PENDING: 'Pendiente',
    IN_REVIEW: 'En revisión',
    APPROVED: 'Aprobada',
    DECLINED: 'Denegada',
    PROCESSING: 'En proceso',
    PAID: 'Pagada',
    REJECTED: 'Rechazada',
    FAILED: 'Fallida',
    REQUESTED: 'Solicitada',
    PENDING_PAYMENT: 'Pago pendiente',
    PENDING_REVIEW: 'En revisión',
    FULFILLED: 'Completada',
    AVAILABLE: 'Disponible',
    HELD: 'Reservada',
    LIVE: 'En vivo',
    REQUIRES_ACTION: 'Requiere acción',
  },
  en: {
    DRAFT: 'Draft',
    ACTIVE: 'Active',
    PAUSED: 'Paused',
    SOLD_OUT: 'Sold out',
    ARCHIVED: 'Archived',
    ISSUED: 'Issued',
    CHECKED_IN: 'Checked in',
    CANCELLED: 'Cancelled',
    REFUNDED: 'Refunded',
    EXPIRED: 'Expired',
    INVALIDATED: 'Invalidated',
    INVITED: 'Invited',
    REVOKED: 'Revoked',
    PENDING: 'Pending',
    IN_REVIEW: 'In review',
    APPROVED: 'Approved',
    DECLINED: 'Declined',
    PROCESSING: 'Processing',
    PAID: 'Paid',
    REJECTED: 'Rejected',
    FAILED: 'Failed',
    REQUESTED: 'Requested',
    PENDING_PAYMENT: 'Pending payment',
    PENDING_REVIEW: 'Pending review',
    FULFILLED: 'Fulfilled',
    AVAILABLE: 'Available',
    HELD: 'Held',
    LIVE: 'Live',
    REQUIRES_ACTION: 'Requires action',
  },
};

/**
 * Badge text for a status code. `kind` decides which vocabulary wins: an event
 * row reads APPROVED as "still in moderation", every other row reads it as
 * "approved", and only the caller knows which one it is holding.
 */
export function statusLabel(
  status: string,
  locale: Locale,
  kind: 'event' | 'generic' = 'event'
): string {
  if (kind === 'event') {
    const label = eventStatusLabel(status, locale);
    if (label) return label;
  }
  return (
    GENERIC_STATUS_LABELS[locale]?.[status] ??
    GENERIC_STATUS_LABELS.es[status] ??
    status.replace(/_/g, ' ')
  );
}

// Ledger entry types, shown on the event Finance page.
const LEDGER_TYPE_LABELS: Record<Locale, Record<string, string>> = {
  es: {
    TICKET_SALE_GROSS: 'Venta de entradas (bruto)',
    PLATFORM_COMMISSION: 'Comisión de la plataforma',
    ORGANIZER_NET_CREDIT: 'Abono neto al organizador',
    REFUND_DEBIT: 'Cargo por reembolso',
    PAYOUT_HOLD: 'Retención de pago',
    PAYOUT_RELEASE: 'Liberación de pago',
    PAYOUT_PAID: 'Pago realizado',
    ADJUSTMENT: 'Ajuste',
  },
  en: {
    TICKET_SALE_GROSS: 'Ticket sale gross',
    PLATFORM_COMMISSION: 'Platform commission',
    ORGANIZER_NET_CREDIT: 'Organizer net credit',
    REFUND_DEBIT: 'Refund debit',
    PAYOUT_HOLD: 'Payout hold',
    PAYOUT_RELEASE: 'Payout release',
    PAYOUT_PAID: 'Payout paid',
    ADJUSTMENT: 'Adjustment',
  },
};

export function ledgerTypeLabel(type: string, locale: Locale): string {
  return LEDGER_TYPE_LABELS[locale]?.[type] ?? type.replace(/_/g, ' ');
}

// Scan outcomes. The API answers in English (the same endpoint serves the
// Android scanner), so the web scanner renders its own copy off the result
// code and only falls back to the server's message for a code it does not know.
const SCAN_RESULT_TITLES: Record<Locale, Record<string, string>> = {
  es: {
    VALID: 'VÁLIDA',
    ALREADY_USED: 'YA USADA',
    INVALID: 'INVÁLIDA',
    CANCELLED: 'CANCELADA',
    REFUNDED: 'REEMBOLSADA',
    EXPIRED: 'VENCIDA',
    EVENT_MISMATCH: 'OTRO EVENTO',
    NO_ACCESS: 'SIN ACCESO',
  },
  en: {
    VALID: 'VALID',
    ALREADY_USED: 'ALREADY USED',
    INVALID: 'INVALID',
    CANCELLED: 'CANCELLED',
    REFUNDED: 'REFUNDED',
    EXPIRED: 'EXPIRED',
    EVENT_MISMATCH: 'EVENT MISMATCH',
    NO_ACCESS: 'NO ACCESS',
  },
};

const SCAN_RESULT_MESSAGES: Record<Locale, Record<string, string>> = {
  es: {
    VALID: 'Entrada válida. Check-in realizado.',
    ALREADY_USED: 'Esta entrada ya tenía check-in.',
    INVALID: 'Entrada no encontrada o anulada.',
    CANCELLED: 'La entrada fue cancelada.',
    REFUNDED: 'La entrada fue reembolsada.',
    EXPIRED: 'La entrada está vencida.',
    EVENT_MISMATCH: 'La entrada pertenece a otro evento.',
    NO_ACCESS: 'No tienes acceso de escáner para este evento.',
  },
  en: {
    VALID: 'Ticket is valid. Checked in.',
    ALREADY_USED: 'Ticket was already checked in.',
    INVALID: 'Ticket not found or invalidated.',
    CANCELLED: 'Ticket was cancelled.',
    REFUNDED: 'Ticket was refunded.',
    EXPIRED: 'Ticket has expired.',
    EVENT_MISMATCH: 'Ticket belongs to a different event.',
    NO_ACCESS: 'You do not have scanner access for this event.',
  },
};

export function scanResultTitle(result: string, locale: Locale): string {
  return SCAN_RESULT_TITLES[locale]?.[result] ?? result.replace(/_/g, ' ');
}

/** Localized scan message, falling back to whatever the server said. */
export function scanResultMessage(result: string, locale: Locale, fallback: string): string {
  return SCAN_RESULT_MESSAGES[locale]?.[result] ?? fallback;
}

// Lowercase status word for the "this ticket is …" sentence on a dead ticket.
