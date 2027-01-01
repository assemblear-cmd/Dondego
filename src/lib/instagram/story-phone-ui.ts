// What the phone looks for on Instagram's screens.
//
// Instagram renames its buttons, so the words travel with every draft instead
// of being built into the phone's app: a change here reaches the phone with the
// next story, and nothing has to be installed again. Each list holds the same
// control in the languages the app may be in; case does not matter.

export const STORY_PHONE_UI = {
  /** What Instagram is told is sharing the picture. It refuses an empty one. */
  sourceApplication: 'dondego',
  labels: {
    /** Only the account's own profile has it, so it says who is signed in. */
    ownProfile: ['Edit profile', 'Editar perfil', 'Редактировать профиль'],
    stickers: ['Stickers', 'Sticker', 'Pegatinas', 'Наклейки', 'Стикеры'],
    linkSticker: [
      'Link Sticker',
      'Link',
      'Sticker de enlace',
      'Enlace',
      'Наклейка "Ссылка"',
      'Наклейка со ссылкой',
      'Ссылка',
    ],
    stickerText: [
      'Customize sticker text',
      '+ Customize sticker text',
      'Personalizar texto del sticker',
      'Personalizar el texto del sticker',
      'Изменить текст наклейки',
      'Настроить текст наклейки',
    ],
    done: ['Done', 'Listo', 'Готово'],
    /** How the description of a sticker that is on the picture begins. */
    placedSticker: ['Sticker.', 'Наклейка.'],
    share: ['Your story', 'Tu historia', 'Ваша история', 'Твоя история'],
  },
  /** Typed in the sticker search when the link sticker is not in sight. */
  stickerSearch: 'link',
} as const;
