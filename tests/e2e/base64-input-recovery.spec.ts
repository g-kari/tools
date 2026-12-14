import { expect, test } from "../browser/csv-json/base64-app-test";
import {
  assertBase64Recovery,
  malformedInputs,
  waitForConversionToolHydrated,
} from "../browser/csv-json/base64-recovery-assertions";

for (const [name, codeUnits] of malformedInputs) {
  test(`Base64 recovers from ${name} without losing input`, async ({ page }) => {
    await assertBase64Recovery(page, codeUnits, "base64-app-error");
  });
}

// A synthetic 2×1 PNG; it contains no user data.
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGMQMgmrmLUHAAYnAmsO3tV6AAAAAElFTkSuQmCC";

for (const width of [1280, 390]) {
  test.describe(`Base64 binary input (${width}px)`, () => {
    test.use({ viewport: { width, height: 844 } });

    test("distinguishes syntax and UTF-8 errors and allows input repair", async ({ page }) => {
      await page.goto("/base64");
      await waitForConversionToolHydrated(page);
      await page.getByRole("tab", { name: "Base64 デコード" }).click();

      const input = page.getByRole("textbox", { name: "Base64 文字列" });
      const output = page.getByRole("textbox", { name: "デコード結果" });
      const alert = page.getByRole("alert");
      const imageLink = page.locator(".tool-container").getByRole("link", {
        name: "Base64画像デコード",
        exact: true,
      });
      const copy = page.getByRole("button", { name: "出力をコピー" });
      await input.fill("44GT44KT44Gr44Gh44Gv");
      await expect(output).toHaveValue("こんにちは");

      await input.fill("SGV=sG8");
      await expect(alert).toContainText("無効な Base64 文字列です");
      await expect(imageLink).toHaveCount(0);
      await expect(output).toHaveCount(0);
      await expect(copy).toBeDisabled();

      await input.fill("/w==");
      await expect(alert).toContainText("Base64 形式は正しいですが");
      await expect(alert).toContainText("UTF-8 テキストとして表示できません");
      await expect(input).toHaveValue("/w==");
      await expect(input).toBeFocused();
      await expect(output).toHaveCount(0);
      await expect(copy).toBeDisabled();

      await input.fill("SGVsbG8=");
      await expect(output).toHaveValue("Hello");
      await expect(alert).toHaveCount(0);
      await expect(imageLink).toHaveCount(0);
      await expect(copy).toBeEnabled();
    });

    test("opens the image decoder without transferring the input", async ({ page }) => {
      await page.goto("/base64");
      await waitForConversionToolHydrated(page);
      await page.getByRole("tab", { name: "Base64 デコード" }).click();
      await page.getByRole("textbox", { name: "Base64 文字列" }).fill(png);

      const link = page.locator(".tool-container").getByRole("link", {
        name: "Base64画像デコード",
        exact: true,
      });
      await expect(link).toHaveAttribute("href", "/base64-image");
      await link.click();
      await expect(page).toHaveURL(/\/base64-image$/);
      const imageInput = page.getByRole("textbox", {
        name: "デコードするBase64文字列または Data URI",
      });
      await expect(imageInput).toHaveValue("");
      await imageInput.fill(png);
      await page.getByRole("button", { name: "Base64文字列を画像としてデコード" }).click();
      const image = page.getByRole("img", { name: "Base64デコードされた画像のプレビュー" });
      await expect(image).toBeVisible();
      await expect(image).toHaveJSProperty("naturalWidth", 2);
    });
  });
}

// An independent synthetic 1×1 PNG for controlled completion order.
const secondPng =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII=";
const firstUri = "data:image/png;base64," + png;
const secondUri = "data:image/png;base64," + secondPng;
const imageDecodeButton = "Base64文字列を画像としてデコード";
const imageCopyButton = "Data URIをクリップボードにコピー";
const imageAnnouncement = '#main-content [role="status"]';

type ControlledDecode = Window & {
  finishSyntheticDecode?: (index: number, result: "load" | "error") => void;
};

test.describe("Base64 image decode uses only the latest input", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ([first, second]) => {
        const NativeImage = window.Image;
        const requests: Array<(result: "load" | "error") => void> = [];
        window.Image = class extends NativeImage {
          override get src() {
            return super.src;
          }
          override set src(value: string) {
            if (value !== first && value !== second) {
              super.src = value;
              return;
            }
            // Keep the scheduled callbacks even when the application detaches them.
            // Invoke one deliberately late to model an obsolete completion.
            const onLoad = this.onload;
            const onError = this.onerror;
            requests.push((result) => {
              if (result === "load") onLoad?.call(this, new Event("load"));
              else onError?.call(this, new Event("error"));
            });
          }
        };
        (window as ControlledDecode).finishSyntheticDecode = (index, result) => {
          if (!requests[index]) throw new Error("Expected a pending synthetic image decode");
          requests[index](result);
        };
      },
      [firstUri, secondUri],
    );
    await page.goto("/base64-image");
    // A preliminary empty submit confirms the application is hydrated before testing races.
    await expect(async () => {
      await page.getByRole("button", { name: imageDecodeButton }).click();
      await expect(page.locator("#decodeInput")).toBeFocused({ timeout: 1000 });
    }).toPass({ timeout: 8000 });
  });

  for (const action of ["clear", "edit", "format", "invalid"] as const) {
    test("discards queued image completion after " + action, async ({ page }) => {
      const input = page.locator("#decodeInput");
      const decode = page.getByRole("button", { name: imageDecodeButton });
      await input.fill(action === "format" ? png : firstUri);
      await decode.click();

      if (action === "clear") {
        await page.getByRole("button", { name: "入力と結果をクリア" }).click();
        await expect(input).toHaveValue("");
      } else if (action === "format") {
        await page.getByLabel("デコード時のMIMEタイプ選択").selectOption("image/jpeg");
        await expect(input).toHaveValue(png);
      } else if (action === "edit") {
        await input.fill(secondUri);
        await expect(input).toHaveValue(secondUri);
      } else {
        await input.fill("!");
        await decode.click();
        await expect(page.locator("#decode-error-msg")).toBeVisible();
      }

      await page.evaluate(async () => {
        (window as ControlledDecode).finishSyntheticDecode?.(0, "load");
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
      });
      await expect(page.locator(".base64-decode-preview img")).toHaveCount(0);
      await expect(page.getByRole("button", { name: imageCopyButton })).toHaveCount(0);
      const announcement = page.locator(imageAnnouncement);
      if (action === "clear") await expect(announcement).toHaveText("クリアしました");
      else if (action === "invalid") await expect(announcement).toContainText("エラー:");
      else await expect(announcement).toHaveText("");
    });
  }

  for (const obsoleteResult of ["load", "error"] as const) {
    test(`latest PNG survives stale ${obsoleteResult}`, async ({ page }) => {
      const input = page.locator("#decodeInput");
      const decode = page.getByRole("button", { name: imageDecodeButton });
      await input.fill(firstUri);
      await decode.click();
      await input.fill(secondUri);
      await decode.click();
      await page.evaluate(() => (window as ControlledDecode).finishSyntheticDecode?.(1, "load"));
      const image = page.locator(".base64-decode-preview img");
      await expect(image).toHaveAttribute("src", secondUri);

      await page.evaluate(async (oldResult) => {
        (window as ControlledDecode).finishSyntheticDecode?.(0, oldResult);
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
      }, obsoleteResult);
      await expect(image).toHaveAttribute("src", secondUri);
      await expect(page.locator("#decode-error-msg")).toHaveCount(0);
      await expect(page.locator(imageAnnouncement)).toHaveText("デコードが完了しました");
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
        origin: new URL(page.url()).origin,
      });
      await page.getByRole("button", { name: imageCopyButton }).click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(secondUri);
    });
  }
});
