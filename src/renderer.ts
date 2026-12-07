interface Window {
  filesystemDemo: {
    getStartupStatus(): Promise<import("./filesystem-status").FilesystemStatus>;
  };
}

async function displayStartupStatus(): Promise<void> {
  const indicator = document.querySelector<HTMLElement>("#startup-status")!;
  const details = document.querySelector<HTMLElement>("#service-details")!;
  const sample = document.querySelector<HTMLElement>("#sample")!;

  try {
    const status = await window.filesystemDemo.getStartupStatus();
    if (status.state === "error") throw new Error(status.message);

    indicator.dataset.state = "ready";
    indicator.textContent = "启动检查通过";
    details.textContent = `MCP ${status.serverVersion} · Node.js ${status.nodeVersion} · 只读`;
    sample.querySelector("pre")!.textContent = status.sample;
    sample.hidden = false;
  } catch (error) {
    indicator.dataset.state = "error";
    indicator.textContent = "启动检查失败";
    details.textContent = error instanceof Error ? error.message : String(error);
  }
}

void displayStartupStatus();
