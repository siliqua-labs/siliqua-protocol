// Only the Chrome APIs Trutina uses, so the build needs no @types/chrome package.
declare namespace chrome {
  namespace storage {
    const local: {
      get(key: string): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };
  }
  namespace alarms {
    function create(name: string, info: { periodInMinutes: number }): void;
    const onAlarm: { addListener(cb: (alarm: { name: string }) => void): void };
  }
  namespace notifications {
    function create(
      id: string,
      options: {
        type: "basic";
        iconUrl: string;
        title: string;
        message: string;
      },
    ): Promise<string>;
    const onClicked: { addListener(cb: (id: string) => void): void };
  }
  namespace action {
    function openPopup(): Promise<void>;
  }
  namespace runtime {
    const onInstalled: { addListener(cb: () => void): void };
    const onMessage: {
      addListener(
        cb: (
          message: unknown,
          sender: unknown,
          sendResponse: (reply: unknown) => void,
        ) => boolean,
      ): void;
    };
    function sendMessage<T>(message: unknown): Promise<T>;
  }
}
