import { expect, it, vi } from "vitest";
import { reloadRoom } from "./online-screen";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/online/client", () => ({
  onlineClient: () => ({
    from(table: string) {
      return {
        select() { return this; },
        eq() { return this; },
        order: () => read(table),
        maybeSingle: () => read(table),
      };
    },
  }),
}));

function session() {
  let missing = false;
  const setters = {
    setRoom: vi.fn(), setSeats: vi.fn(), setGame: vi.fn(), setHand: vi.fn(),
    setMissing(value: boolean) { missing = value; },
  };
  const reload = (room: unknown, failedTable = "") => {
    read.mockImplementation((table) => table === failedTable
      ? { data: null, error: new Error("offline") }
      : { data: table === "rooms" ? room : null, error: null });
    return reloadRoom("room", "user", setters);
  };
  return { reload, missing: () => missing, ...setters };
}

it("recovers from a failed initial read on the same subscription", async () => {
  const view = session();
  expect(await view.reload(null, "rooms")).toBe(false);
  expect(view.missing()).toBe(false);
  expect(await view.reload({ code: "ABCD" })).toBe(true);
  expect(view.setRoom).toHaveBeenCalledWith({ code: "ABCD" });
  expect(view.missing()).toBe(false);
});

it("shows a confirmed removal until a successful read finds the room again", async () => {
  const view = session();
  expect(await view.reload({ code: "ABCD" })).toBe(true);
  await view.reload(null);
  expect(view.missing()).toBe(true);
  expect(await view.reload(null, "rooms")).toBe(false);
  expect(view.missing()).toBe(true);
  expect(await view.reload({ code: "ABCD" })).toBe(true);
  expect(view.missing()).toBe(false);
});

it("keeps the last complete snapshot when the hand read fails", async () => {
  const view = session();
  expect(await view.reload({ code: "ABCD" })).toBe(true);
  await view.reload({ code: "EFGH" }, "room_hands");
  expect(view.setRoom).toHaveBeenCalledTimes(1);
  expect(view.setHand).toHaveBeenCalledTimes(1);
});
