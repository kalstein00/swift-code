import { View, div } from "gpui-kit";
import { closeOverlay, focused, panes, props, run, spaces } from "herdr";

export default class SwiftCodeLauncher extends View {
  init(_props, cx) {
    const space = spaces().find(({ id }) => id === focused()?.space);
    cx.timer.after(0, () => {
      const overlay = props()?.overlay;
      if (overlay) closeOverlay(overlay);
      if (!space) return;
      const workspace = panes().find(
        (pane) => pane.mod === "swiftcode" && space.tabs.some(({ id }) => id === pane.tab),
      );
      if (workspace) {
        run("tab.select", { id: workspace.tab });
        return;
      }
      run("tab.new", {
        space: space.id,
        name: "SwiftCode",
        mod: "swiftcode",
        props: { machine: space.machine, folder: space.folder },
      });
    });
  }

  render() {
    return div();
  }
}
