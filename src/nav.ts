// Lets any screen switch tabs (e.g. tapping a lock in the red banner opens the tab where you clear it).
let handler: ((tab: string) => void) | null = null;

export function setTabHandler(h: ((tab: string) => void) | null) {
  handler = h;
}

export function goToTab(tab: string) {
  handler?.(tab);
}
