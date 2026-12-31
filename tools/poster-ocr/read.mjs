// Prints the words on a picture as a JSON array of lines.
//
//   node tools/poster-ocr/read.mjs poster.png
//
// Runs as a program of its own (see src/lib/instagram/poster-text.ts), so that
// the site never installs the recognition runtime and the runtime never sees the
// poster's secrets.

import Ocr from '@gutenye/ocr-node';

const ocr = await Ocr.create();
const lines = await ocr.detect(process.argv[2]);
process.stdout.write(JSON.stringify((lines.texts ?? lines).map((line) => line.text)));
// The runtime keeps its threads alive otherwise.
process.exit(0);
