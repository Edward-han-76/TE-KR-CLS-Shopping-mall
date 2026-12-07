export type ProductCategory = 'PCB' | 'Plug' | 'Cap' | '액서서리';

export const PRODUCT_CATEGORIES: ProductCategory[] = ['PCB', 'Plug', 'Cap', '액서서리'];

export interface PriceTier {
  minQty: number;
  unitPrice: number;
}

export interface ProductSpecItem {
  label: string;
  value: string;
}

export interface ProductSpecGroup {
  groupTitle: string;
  items: ProductSpecItem[];
}

export interface CatalogDocument {
  id: string;
  docType: 'Product Specification' | 'Application Specification' | 'Catalog' | 'Compliance';
  docNumber: string;
  title: string;
  language: string;
  revision: string;
  summary: string;
  teUrl: string;
}

export interface DrawingDimension {
  code: string;
  label: string;
  mm: string;
  inch: string;
  tolerance: string;
}

export interface ProductDrawing {
  drawingNumber: string;
  revision: string;
  projection: 'Third Angle (제3각법)' | 'First Angle (제1각법)';
  scale: string;
  positions: number;
  rows: number;
  pitchMm: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  pcbHoleMm?: number;
  panelCutoutMm?: string;
  schematicType: 'pcb-header' | 'plug-housing' | 'cap-housing' | 'accessory-contact' | 'accessory-backshell';
  dimensions: DrawingDimension[];
  cadFormats: string[];
  teCadUrl: string;
}

export type ConnectorRole =
  | 'plug'
  | 'cap'
  | 'pcb'
  | 'clamp'
  | 'sealing-cap'
  | 'pin-contact'
  | 'socket-contact'
  | 'backshell'
  | 'seal-plug';

export interface Product {
  partNumber: string;
  teInternalNumber: string;
  name: string;
  englishName: string;
  category: ProductCategory;
  manufacturer: string;
  productFamily?: string;
  series: string;
  positions?: number;
  waterproof?: boolean;
  ipRating?: string;
  shellSize?: string;
  connectorRole?: ConnectorRole;
  summary: string;
  imageUrl: string;
  teProductUrl: string;
  moq: number;
  packUnit: string;
  stockQty: number;
  leadTime: string;
  rohsStatus: string;
  ulRating: string;
  priceTiers: PriceTier[];
  specGroups: ProductSpecGroup[];
  catalogDocs: CatalogDocument[];
  drawing: ProductDrawing;
  relatedPartNumbers: string[];
  updatedAt: string;
}

export interface TaxInvoiceInfo {
  issueTaxInvoice: boolean;
  companyName: string;
  businessNumber: string;
  ceoName: string;
  businessType: string;
  businessItem: string;
  businessAddress: string;
  taxEmail: string;
}

export interface OrderLineItemInput {
  partNumber: string;
  quantity: number;
}

export interface OrderLineItemRecord {
  partNumber: string;
  productName: string;
  category: ProductCategory;
  series: string;
  quantity: number;
  appliedUnitPrice: number;
  supplyAmount: number;
}

export interface OrderSubmissionPayload {
  partNumber: string;
  quantity: number;
  items?: OrderLineItemInput[];
  bundleLabel?: string;
  buyerName: string;
  phone: string;
  postalCode: string;
  address: string;
  addressDetail: string;
  deliveryMemo: string;
  taxInvoice: TaxInvoiceInfo;
}

export interface OrderRecord {
  orderId: string;
  createdAt: string;
  partNumber: string;
  productName: string;
  category: ProductCategory;
  quantity: number;
  appliedUnitPrice: number;
  items?: OrderLineItemRecord[];
  bundleLabel?: string;
  supplyAmount: number;
  vatAmount: number;
  shippingFee: number;
  totalAmount: number;
  buyerName: string;
  phone: string;
  postalCode: string;
  address: string;
  addressDetail: string;
  deliveryMemo: string;
  taxInvoice: TaxInvoiceInfo;
  emailRecipient: string;
  emailSubject: string;
  emailBody: string;
  emailDispatchStatus: 'sent' | 'queued_no_smtp' | 'failed';
  emailDispatchMessage: string;
}

export interface BulkExcelRow {
  partNumber: string;
  moq: number;
  priceTiers: PriceTier[];
  name?: string;
  category?: ProductCategory;
  productFamily?: string;
  series?: string;
  positions?: number;
  waterproof?: boolean;
  ipRating?: string;
  shellSize?: string;
  stockQty?: number;
}

export interface AutoAddProductInput {
  partNumber: string;
  salesQty: number;
  priceTiers: PriceTier[];
  category?: ProductCategory | 'AUTO';
  productFamily?: string;
  series?: string;
  positions?: number;
  waterproof?: boolean;
  shellSize?: string;
  name?: string;
}

export interface AutoAddResultItem {
  partNumber: string;
  action: 'created' | 'updated';
  category: ProductCategory;
  name: string;
  series: string;
  imageUrl: string;
  photoFetched: boolean;
  moq: number;
  stockQty: number;
  priceTiers: PriceTier[];
}
