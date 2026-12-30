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
