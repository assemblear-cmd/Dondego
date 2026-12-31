# DondeGO

## Instagram stories

Every story, published by the workflow or by hand, follows these rules:

1. The event's original poster is shown whole, with nothing drawn on it.
2. The event's address, `dondego.cl/ig/<code>`, is written below the poster.
3. When the poster does not name its event, the name and the kind of event are
   written below it: "El Cascanueces / Ballet".

`storyImage` in `src/lib/instagram/frame.ts` draws all of it: use it instead of
composing a picture another way. Details: `docs/instagram-poster.md`.
