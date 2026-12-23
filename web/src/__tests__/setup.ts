import "@testing-library/jest-dom/vitest";

// Node 26 exposes an uninitialized global localStorage getter when --localstorage-file is omitted,
// which can shadow jsdom's Storage implementation. Provide a minimal in-memory Storage shim if absent.
if (typeof window !== "undefined" && typeof window.localStorage?.getItem !== "function") {
  const store = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    }
  };
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: memoryStorage
  });
}
