# Independent Client COA QR (`Rusheru/My-qr-code`)

`https://rusheru.github.io/My-qr-code/` is an **independent** QR code dedicated to the specific earlier client drawing(s) whose physical Certificate of Authenticity already carries it — it is **not** the main QR code for the entire portfolio website.

New commissioned drawings added in **CMS → Gallery & COAs** automatically generate their own unique, downloadable PNG QR code pointing directly to `/?cert=RMC-...#verify`.

## Optional: Forwarding `My-qr-code` to a specific COA record

Only if you ever want `Rusheru/My-qr-code` to forward to a specific COA record on `Rusheru-Art-Website`:

1. Deploy `Rusheru-Art-Website` (e.g., GitHub Pages at `https://rusheru.github.io/Rusheru-Art-Website/` or Vercel/custom domain).
2. Use the snippet from **CMS → Independent QR & COA** (with your target `RMC-...` certificate number) in `Rusheru/My-qr-code/index.html`.
