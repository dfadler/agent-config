# Sign-in routes

Install `agy` from [Google's install page](https://antigravity.google/docs/install/), then
use one route. The user runs these; keys and sign-ins stay out of the chat.

- **Google account:** run `agy login`.
- **Your own API key:** set `"modelProvider": "gemini"` in
  `~/.gemini/antigravity-cli/settings.json` and export `GEMINI_API_KEY`
  ([docs](https://antigravity.google/docs/pay-as-you-go/)).
- **Google Cloud project:** enable `aiplatform.googleapis.com` on the project, then
  ([docs](https://antigravity.google/docs/business/authentication/)):

  ```bash
  gcloud auth application-default login --project <project-id>
  export AGY_ADC_AUTH=true
  export GOOGLE_CLOUD_LOCATION=global
  ```

Antigravity's [terms](https://antigravity.google/terms) bar using its sign-in from
third-party tools, so call `agy` itself and leave its tokens where they are.
