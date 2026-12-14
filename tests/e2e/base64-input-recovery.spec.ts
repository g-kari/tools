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
