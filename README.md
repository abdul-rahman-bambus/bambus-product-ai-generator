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

## Canva setup

Start with npm run local and open http://127.0.0.1:5190. Upload your product and choose Remove background & edit photo → Create Canva ad. Alternatively use Create Canva ad under a generated OpenAI image. Choose the studio composition or transparent cutout, then adjust the format, headline, call to action and palette. Square, portrait and story formats preserve the ad aspect ratio. Confirm dimensions and typography in Canva before exporting. The source image is one layer. Studio shadows and photographic adjustments are baked into that layer.

### Without developer access

Select Download editable PPTX. Drag the file onto the Canva homepage or use Canva's file import. Open the imported design. The slide contains a photo and separate text boxes for any headline and call to action. No Canva credentials are needed to create this file. Uploading it shares its contents with Canva.

### Direct import on Ubuntu

1. Create a Canva Connect integration at https://www.canva.com/developers/integrations with a Canva account eligible for integration development. Enable design:content:write, design:content:read and design:meta:read. Reconnect after enabling read access. Register exactly http://127.0.0.1:5190/api/canva/callback under the OAuth client’s redirect URIs. Confirm the entry is saved. Return navigation → Return URL is for leaving the design editor and does not register an OAuth redirect. For the optional Back to Bambus button, set Return navigation → Return URL to http://127.0.0.1:5190/api/canva/return. Keep the original ad dialog open. The return tab signals the matching draft, then tries to close itself. If browser focus stays in Canva, switch to the existing Bambus tab. Check http://127.0.0.1:5190/api/canva/status for the exact redirectUri sent by the local server. Development access and distribution depend on Canva's account and review rules.
2. Add CANVA_CLIENT_ID and CANVA_CLIENT_SECRET to the existing ignored .env file, one NAME=value per line. Keep existing settings. Never use a VITE_ prefix. Set permissions with chmod 600 .env and restart npm run local.
3. Use the exact 127.0.0.1 address above. Connect Canva opens a new tab. Approve access and return to the ad. Send ad to Canva uploads a single PPTX with the selected image and text. Follow the edit link or open Projects. No social network post is published.
4. Sessions are in server memory. Reconnect after a restart or token expiration. Disconnect locally clears this browser's server session. Revoke access in Canva to remove the grant. The cloud preview does not enable the local OAuth routes.

References: https://www.canva.dev/docs/connect/authentication/ and https://www.canva.dev/docs/connect/api-reference/design-imports/


### Import a Canva edit

Send a new ad after connecting, open the edit link and wait for Canva to save changes. Use Return to Bambus Product AI. Bambus requests page 1 as a PNG for the design it sent in this session. Use Refresh from Canva to retry if an edit is missing or the browser blocked the handoff. Compare with the original layout and download the PNG before closing the dialog. Text layers remain editable in Canva. Bambus keeps the original product, listing and PPTX layout unchanged. Designs created before this update or outside the current session remain available through Canva Projects.

### Marketplace master

Open **Marketplace Master** from the navigation menu to edit a record or select **+ Add marketplace** at the end of the list. You can replace its icon with a logo, deactivate it, and change the five Excel headers, AI writing instructions, dimensions and image format. With Node 24 or newer, run `npm run local` to store records and uploaded logos in `.bambus/markets.sqlite` inside this checkout. The cloud preview still uses browser storage. The bundled Shopify, WooCommerce, Instagram, Facebook and Etsy marks come from Simple Icons. Other records use initials or a symbol until you upload a logo.

Choose one or more marketplaces before generating. Leave all unchecked for a general listing. Tailored Ollama mode and OpenAI process one product and marketplace at a time. With OpenAI, 25 rows and 10 selections mean 250 separately billed listing requests. The basic English template does not interpret custom instructions.

Switch drafts to review and edit. Export Excel includes all successful drafts in separate worksheets. Bulk listings use the same selection and include a status per row. Review the sheets against your seller portal's current category template before uploading.

Download an image for the displayed draft from its reference photo or generated image. For background changes, open Photo studio and pick a selected marketplace size there. Each download fits the full image inside the chosen dimensions with white padding. Sizes are editable starting points. Check current requirements before publishing.

### Local migration and faster drafts

First open http://127.0.0.1:5190 in the browser profile where you saved your master. Wait for the SQLite status and check the names and logos before clearing site data. Bambus migrates the previous browser master automatically while SQLite has no edits. It removes the old browser copy after successful transfer. A different older master in another browser stays there if the database already has edits. Reload to see changes made in another browser. A stale save is rejected. Stop the app and copy `.bambus/markets.sqlite` somewhere safe before moving or deleting the checkout. Git ignores this file.

Choose **Fast** under Ollama generation to request a concise draft once per product, including in Excel batches. Large reference photos are reduced to 896 px on the longest edge for this request only. Drafts share text with local formatting such as Instagram hashtags. Use **Tailored** for custom per-marketplace instructions. Ollama is asked to keep the model in memory for 15 minutes between requests.

### Product library

Run `npm run local` and open **Product library** to search saved titles. Successful new listing runs and bulk workbook rows save automatically in the same local SQLite file as the marketplace master. Each product keeps its original inputs, one editable draft per successful marketplace and a snapshot of the export columns and image sizes. Generating again creates a new entry. Select **Save changes** after editing the listing fields. The input form is for new generations. Reopening a product leaves your current AI provider selection in place.

Reference photos, generated images and imported Canva PNGs are stored locally. In Photo studio, choose **Save image to library** to keep a rendered version. An image without a matching listing gets its own entry. Click an image to download it or use **Edit photo** to create another version. Canva layers remain in Canva. Use **Export Excel** or **Export all** for listing text. Reopening and exporting require no AI requests.

The library is available to browsers accessing this local server. It contains your product photos and text in plain SQLite storage. Keep backups private and allow disk space for new versions. Stop the server before copying `.bambus/markets.sqlite`. Older downloads and unsaved work from previous app versions are not imported.

### Export selected products with images

Open **Product Library** in the left menu. Tick individual rows or use **Select page**. Selections persist across searches and pages until you clear them or reload the page. Save any listing edits first. **Export Excel with images** loads the selected records from SQLite and creates one workbook grouped by saved marketplace. Different saved headers for the same marketplace get numbered tabs. General listings and standalone images go on the General sheet.

Every saved image version is embedded as a 240 × 240 JPEG preview with white padding. Saved images belong to the product and appear on each applicable sheet. Full-resolution files remain available in the library. Products without photos still export. The export runs locally without AI requests.

### Studio interface

[Desktop preview](docs/studio-desktop.png) · [Mobile preview](docs/studio-mobile.png)

Use the toolbar to choose a provider and generation mode. Drop a product photo into Product details or click the upload area. **Bulk import** opens the workbook tools. Use **Product Library** for saved products and **Marketplace Master** to configure marketplaces. The navigation moves above the form on narrow screens.

### Catalogs and branding

Product Library and Marketplace Master both offer Grid and List views. Select records individually or use Select page (products) or Select visible (marketplaces). The selection persists across views and searches. Edit opens a single record. Export Excel uses the selected saved records. The marketplace workbook includes the logo or initial, active status, image settings, listing instructions and column headers.

Confirm deletion only after checking the selection. Product deletion permanently removes the saved drafts and photos together. Marketplace deletion removes its configuration from future selections and keeps previously saved product drafts. Older drafts match marketplace logos by name when possible.

In **Settings**, select a PNG, JPEG or WebP under 4 MB, check the preview and click **Save logo**. The image replaces the sidebar icon and wordmark. **Restore Bambus logo** resets it. Local mode stores the branding in the existing SQLite file. Cloud preview stores branding in the current browser.
