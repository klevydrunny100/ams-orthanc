declare module 'dicom-parser' {
  export interface DataSet {
    string(tag: string): string | undefined
    intString(tag: string): number | undefined
    uint16(tag: string): number | undefined
  }
  export function parseDicom(byteArray: Uint8Array, options?: object): DataSet
}
