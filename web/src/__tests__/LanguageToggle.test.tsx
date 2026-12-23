import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider, useTranslation } from "react-i18next";
import i18n, { LOCALE_STORAGE_KEY } from "../locales";
import { LanguageToggle } from "../components/layout/LanguageToggle";

function DemoLabel() {
  const { t } = useTranslation("common");
  return <span>{t("status.partial")}</span>;
}

describe("LanguageToggle", () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await i18n.changeLanguage("en");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ settings: { locale: "zh-CN" } }) })
    );
  });

  it("switches UI strings live between English and Simplified Chinese and persists choice", async () => {
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <LanguageToggle />
        <DemoLabel />
      </I18nextProvider>
    );

    expect(screen.getByText("PARTIAL FAILED")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "中文" }));

    expect(await screen.findByText("部分失败")).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("zh-CN");

    await user.click(screen.getByRole("button", { name: "EN" }));
    expect(await screen.findByText("PARTIAL FAILED")).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("en");
  });
});
