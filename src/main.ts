// Der ganze Sideloader liegt als App im Kit (`obsidian-kit` `src/apps/anysource-sideloader/`, vendort unter `src/vendor/kit-app/anysource-sideloader/`). Hier steht nur der Einstieg.
import { Plugin } from "obsidian";
import { mountAnysourceSideloader, type SideloaderController } from "./vendor/kit-app/anysource-sideloader";

export default class AnySourceSideloaderPlugin extends Plugin {
  /** Zustand und Abläufe der App; GUI-Smoke und Aufnahmen greifen darüber zu. */
  controller: SideloaderController | null = null;

  async onload(): Promise<void> {
    this.controller = await mountAnysourceSideloader(this);
  }
}
