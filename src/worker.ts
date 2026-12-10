import { analyze } from "./archive";
self.onmessage = async ({ data }: { data: Blob }) => {
  try {
    const report = await analyze(data, (done, total) =>
      postMessage({ done, total }),
    );
    postMessage({ report });
  } catch {
    postMessage({
      error:
        "ZIP을 열 수 없습니다. 인스타그램에서 내려받은 온전한 ZIP 파일을 다시 선택해 주세요.",
    });
  }
};
