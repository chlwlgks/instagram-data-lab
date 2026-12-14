import { runPool } from "./attachmentPool.ts";
import { analyze } from "./archive";
self.onmessage = async ({ data }: { data: Blob }) => {
  try {
    let last=0;
    const report = await analyze(data, (done, total) => {
      const now=performance.now();
      if (!done || done===total || now-last>=50) {
        postMessage({done,total});
        last=now;
      }
    },runPool);
    postMessage({ report });
  } catch {
    postMessage({
      error:
        "ZIP을 열 수 없습니다. 인스타그램에서 내려받은 온전한 ZIP 파일을 다시 선택해 주세요.",
    });
  }
};
