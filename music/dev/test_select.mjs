import assert from "node:assert/strict";
import { range, withRange, moveCursor, edgeSpeed, EDGE_MAX_SPEED } from "../select.js";

const o = ["a", "b", "c", "d", "e", "f"];
assert.deepEqual(range(o, "b", "d"), ["b", "c", "d"]); assert.deepEqual(range(o, "d", "b"), ["b", "c", "d"]); assert.deepEqual(range(o, "x", "b"), []);
assert.deepEqual([...withRange(new Set(["f"]), o, "b", "e")].sort(), ["b", "c", "d", "e", "f"]);
assert.deepEqual([...withRange(new Set(), o, "b", "c")], ["b", "c"]);                 // dragged back: smaller again
assert.equal(moveCursor(o, "c", "ArrowDown"), "d"); assert.equal(moveCursor(o, "a", "ArrowUp"), "a"); assert.equal(moveCursor(o, "c", "End"), "f");
assert.equal(moveCursor(o, "c", "PageDown", 10), "f"); assert.equal(moveCursor(o, null, "ArrowDown"), "a"); assert.equal(moveCursor([], "a", "Home"), null);
assert.equal(edgeSpeed(300, 100, 700), 0); assert.equal(edgeSpeed(100, 100, 700), -EDGE_MAX_SPEED); assert.equal(edgeSpeed(700, 100, 700), EDGE_MAX_SPEED);
assert.ok(edgeSpeed(650, 100, 700) > 0 && edgeSpeed(650, 100, 700) < EDGE_MAX_SPEED);
console.log("select: all checks passed");
