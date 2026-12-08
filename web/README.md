# Moth web UI

React and Monaco front end for the Moth desktop app.

```sh
pnpm install
pnpm run build
pnpm run lint
```

`pnpm run build` writes `web/dist`, which `moth.desktop` loads. The app needs
the desktop shell; opening `web/dist/index.html` in a browser does not connect
to the engine.
