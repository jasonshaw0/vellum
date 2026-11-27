import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource-variable/instrument-sans/wght.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource-variable/caveat/wght.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import { mount } from "svelte";
import App from "./App.svelte";

const target = document.getElementById("app");
if (!target) throw new Error("#app element missing");

// ?kit shows the component gallery (development only).
if (import.meta.env.DEV && new URLSearchParams(location.search).has("kit")) {
  void import("./ui/kit/KitGallery.svelte").then((m) => mount(m.default, { target }));
} else {
  mount(App, { target });
}
