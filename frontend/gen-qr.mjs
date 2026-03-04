import QRCode from "qrcode";
import fs from "fs";

const url = process.argv[2];
if (!url) {
  console.error("Usage: node tools/gen-qr.mjs https://goc6.vn/q?store_id=1");
  process.exit(1);
}

const out = "qr.png";
const buf = await QRCode.toBuffer(url, { width: 800, margin: 2 });
fs.writeFileSync(out, buf);
console.log("Wrote", out);

