import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizarClave, claveOculta } from "../src/proyeccion/clave.js";

test("normalizarClave acepta claves tk_ de ntfy (sin espacios) y rechaza lo demás", () => {
  assert.equal(normalizarClave("  tk_abcdefghij1234567890abcdefg \n"), "tk_abcdefghij1234567890abcdefg");
  for (const malo of ["", "abc", "tk_", "tk_corta", "Bearer tk_abcdefghij123", "tk_abc def ghij 12345", null, 5, "tk_" + "a".repeat(61)])
    assert.equal(normalizarClave(malo), "", String(malo));
});

test("claveOculta solo deja ver los 4 últimos caracteres", () => {
  assert.equal(claveOculta("tk_abcdefghij1234567890abcdefg"), "tk_…defg");
  assert.equal(claveOculta(""), "");
});
