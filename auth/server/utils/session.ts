import type { H3Event, SessionConfig } from 'h3';
import crypto from 'uncrypto';
import { normalizeBillingUnits } from '~/apps/erp/features/erp/billing/shared/utils/billing-units';
import { useChunkedAuthSession } from './chunked-session';

const runtimeAuth = useRuntimeConfig().auth;
const isProd = process.env.NODE_ENV === 'production'

const sessionConfig: SessionConfig = {
  name: runtimeAuth.name,
  password: runtimeAuth.password,
  cookie: {
    secure: isProd,             // HTTPS only in prod
    sameSite: isProd ? 'none' : 'lax',
    maxAge: 31536000,
  },
};
export type AuthSession = {
    id: string;
    cleanup: boolean;
    cleanupCode?: string;
    category: string[];
    purchaseExpenseCategoryId: string;
    name: string | null;
    description?: string;
    thankYouNote?: string;
    refundPolicy?: string;
    returnPolicy?: string;
    companyPhone?: string;
    selectedAccounts?: { companyId: string; version?: number; defaults: Record<string, Record<string, string>> };
    selectedAccountsPacked?: string;
    email: string;
    image: string | null;
    companyId: string;
    delegatedHeadOfficeId?: string;
    allStores?: boolean;
    organizationHeadOfficeId?: string;
    readCompanyId?: string;
    companyType: string;
    companyName: string;
    storeUniqueName?: string;
    isTaxIncluded: boolean;
    isCostIncluded: boolean;
    isAiImage: boolean;
    isUserTrackIncluded: boolean;
    isLite:Boolean;
    pointsValue?: number;
    currency?: string;
    logo?: string;
    role: string;
    pipelineId: string;
    address?: any;
    openTime?: string;
    closeTime?: string;
    closingDate?: string | null;
    gstin: string;
    accHolderName: string;
    ifsc: string;
    accountNo: string;
    bankName: string;
    upiId: string;
    type: string;
    code: string;
    authSessionVersion: string;
    plan:string;
    deliveryType: string[];
    deliveryMode: string[];
    deliveryRadius?: number;
    deliveryDiscount?: number;
    codCharge?: number;
    commissionRate?: number;
    printerLabelSize?: string;
    cash?: number;
    bank?: number;
    openingCashDate?: string | null;
    openingBankDate?: string | null;
    showProductCollection?: boolean;
    productInputs?: {
        name: boolean;
        brand: boolean;
        category: boolean;
        subcategory?: boolean;
        description: boolean;
    };

    variantInputs?: {
        name: boolean;
        code: boolean;
        sprice: boolean;
        pprice: boolean;
        dprice: boolean;
        discount: boolean;
        qty: boolean;
        unit?: string[];
        sizes: boolean;
        // Allowed "Size"/"Shade"/"Thickness"… labels; a variant picks one into
        // Variant.sizeLabel. One entry ⇒ the product form applies it silently.
        sizeLabels?: string[];
        images: boolean;
        button: boolean;
    };
};

export const useAuthSession = async (event: H3Event) => {
    const session = await useChunkedAuthSession<AuthSession>(event, sessionConfig);
    return session;
};

export const requireAuthSession = async (event: H3Event) => {
    const session = await useAuthSession(event);
    if (!session.data.email) {
        throw createError({
            message: 'Not Authorized',
            statusCode: 401,
        });
    }
    return session;
};

export async function hash(str: string) {
    const msgUint8 = new TextEncoder().encode(str);
    const hashBuffer = await crypto.subtle.digest('SHA-512', msgUint8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    return hashHex;
}

export { normalizeBillingUnits };
