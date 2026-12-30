# Bambus Product AI Generator

Use Node 24.5+ and run `npm ci`, `npm test`, then `npm run dev`. This builds the client and starts Express on port 5173. After client edits run `npm run build` and refresh. Restart with `npm start` for server or environment changes.

Use the authenticated private cloud preview. Anyone with server access can spend API credit. Add authentication and enforce per-user budgets before exposing this service publicly.

Set OPENAI_API_KEY in server secrets for api.openai.com (or an ignored local .env), then restart. Never use a VITE_ prefix. The server calls OpenAI Responses with gpt-4.1-mini, store disabled and optional image_generation. Model access and API billing are required. Listing generation sends the form and optional reference photo. Create image makes a separate billed request using edited product details and the reference. Check output for accuracy. Ollama and English templates work without OpenAI credentials.

Use Clear before entering a new product. Upload JPEG, PNG or WebP up to 4 MB. Download or copy drafts before reloading. For bulk use the first worksheet of the template with Product, Features and Audience columns in order. Up to 25 rows, 1 MB, one listing request per row. Check Status for errors before retrying individual rows. The private server limits generation to 35 requests per minute per connecting IP.

Tests simulate provider responses and never require paid calls.

## Local Ubuntu and Codex

Clone the GitHub main branch. Put OPENAI_API_KEY in an ignored .env file with permissions 600. Run `npm run local` from the repository and open http://127.0.0.1:5190. This command pulls from origin/main on a clean main checkout, installs locked dependencies when needed, builds and starts on loopback. Only use automatic updates with a trusted remote. Diverged branches require manual reconciliation. Stop with Ctrl+C and repeat to pick up changes. For offline startup after building use `npm start -- --local`.

Run the Codex CLI in this folder for direct local edits. Review changes before committing and pushing. Cloud edits must reach GitHub main before the local launcher can fetch them. Never commit your .env file.

## Local photo listings on Ubuntu

Install Ollama from https://ollama.com/download/linux on the same computer as Bambus. Keep the default loopback binding. Run:

```bash
sudo systemctl enable --now ollama
ollama pull gemma3:4b
ollama list
npm run local
```

If using a manual installation without systemd, leave `ollama serve` running in a separate terminal. Open http://127.0.0.1:5190 and select Ollama. Clear the sample, upload a JPEG, PNG or WebP up to 4 MB and generate. Confirm the detected details before use. The 4B version supports images. The 1B version does not. First load and CPU-only generation may take several minutes.

The default provider uses only http://127.0.0.1:11434/api/chat on the server machine. No OpenAI key is needed. No automatic switch to paid services occurs. After installation and build, `npm start -- --local` skips Git and runs offline. Excel generation also follows the provider selection. Creating new images requires explicitly selecting OpenAI and generating an OpenAI listing.

## Photo studio on Ubuntu

Stop the local Bambus server with Ctrl+C. From the project folder run:

```bash
git pull --ff-only origin main
npm run local
```

The launcher installs the new dependencies and rebuilds the app. For a manual refresh use `npm ci && npm run build && npm start -- --local`. The first install needs network access. After building, use `npm start -- --local` to skip network updates.

In current Chrome or Firefox open http://127.0.0.1:5190. Upload one JPEG, PNG or WebP up to 4 MB. Select **Remove background & edit photo**. Listing generation is independent. It still uses the original photo.

- **Cutout PNG** saves the cropped transparent subject without adjustments or shadow. Edge cleanup affects both downloads.
- **Download studio PNG** saves the displayed background, brightness, size and shadow at the selected dimensions. Use Pure white and None for a clean catalog image. Use Warm sand and Contact for a tabletop effect.
- Check thin cables, glass, reflections and similar foreground/background colours. The mask is an estimate. Try a clearer input if edge cleanup cannot recover detail. The working image is limited to 2400 pixels on its longest side. Enlarging a small original cannot recover missing detail.

The browser worker uses the U²-Net small model (u2netp from @rmbg/model-u2netp) and ONNX Runtime Web on CPU. Model and runtime assets ship in the local build. Photo editing requires no Python service, API key or Ollama process. No photo is sent to a remote service by the editor. Provider settings apply separately to listing and paid image generation.
