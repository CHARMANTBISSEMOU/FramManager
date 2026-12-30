Vendored for OTA compatibility (no native modules or Node-only Buffer polyfill):
- jpeg-js 0.4.4, `lib/encoder.js` and `lib/decoder.js`; BSD-3-Clause, copyright and additional attribution retained in source. The encoder's output is changed from Node Buffer to Uint8Array.
- pako 1.0.11, `dist/pako_inflate.min.js`; MIT license, unmodified. Used exclusively through bounded streaming PNG inflate.
Sources: https://github.com/jpeg-js/jpeg-js and https://github.com/nodeca/pako
