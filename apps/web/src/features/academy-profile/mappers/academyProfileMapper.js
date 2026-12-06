import { createRecordMapper } from "../../../shared/utils/createRecordMapper.js";
import { getFileContentUrl, publicLogoUrl } from "../../../services/fileService.js";

const baseMapper = createRecordMapper();

export const academyProfileMapper = {
  ...baseMapper,
  fromApi(record) {
    return {
      ...baseMapper.fromApi(record),
      logo: record.logoFileId ? publicLogoUrl : "",
      feeQr: record.feeQrFileId ? getFileContentUrl(record.feeQrFileId) : "",
    };
  },
};
