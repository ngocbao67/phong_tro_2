// Keep the codes in API filters and saved chats, and use these labels in replies and cards.
export const landmarkLabels = {
  ICTU: 'ĐH CNTT & Truyền thông',
  TNUT: 'ĐH Kỹ thuật Công nghiệp',
  TUMP: 'ĐH Y Dược',
  TNUE: 'ĐH Sư phạm',
  TUEBA: 'ĐH Kinh tế',
  TUAF: 'ĐH Nông Lâm',
  TNUS: 'ĐH Khoa học',
  SAMSUNG: 'Samsung Yên Bình',
  KCN_SONGCONG: 'KCN Sông Công',
  KCN_DIEMTHUY: 'KCN Điềm Thụy',
  BVTW_TN: 'Bệnh viện Trung ương',
  BVA_TN: 'Bệnh viện A',
  TT_TPTN: 'Trung tâm TP. Thái Nguyên',
};

export function landmarkLabel(code?: string): string {
  if (!code) return 'điểm mốc';
  return Object.hasOwn(landmarkLabels, code) ? landmarkLabels[code as keyof typeof landmarkLabels] : code;
}
