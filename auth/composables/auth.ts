export const useAuth = () => useNuxtApp().$auth;

export const authLogin = async (email: string, password: string) => {
    const config = useRuntimeConfig();
    
    const res = await $fetch('/api/auth/login', {
        method: 'POST',
        body: { email, password },
        credentials: 'include',
    });
    if (import.meta.client) clearOfflineTill();
    await useAuth().updateSession();
    return res;
};

export const authRegister = async (
    email: string,
    name: string,
    companyname: string,
    password: string,
    plan: string,
    type: string,
) => {
    const config = useRuntimeConfig();
    const res = await $fetch('/api/auth/register', {
        method: 'POST',
        body: { email, name, companyname, password, plan, type },

    });
    await authLogin(email, password);
    return res;
};

export const authForgetPassword = async (current_password: string, password: string) => {
    const config = useRuntimeConfig();
    const res = await $fetch('/api/auth/forgetPassword', {
        method: 'POST',
        body: {
            current_password,
            password,
        },

    });
    return res;
};

export const authLogout = async () => {
    const config = useRuntimeConfig();
    await $fetch('/api/auth/logout', {
        method: 'POST',

    });
    if (import.meta.client) clearOfflineTill();
    await useAuth().updateSession();
    await navigateTo('/');
};

function clearOfflineTill() {
    try { localStorage.removeItem('storetools:offline-till'); }
    catch { /* Browser storage may be unavailable. */ }
}

export const checkEmailExist = async (email: string) => {
    const config = useRuntimeConfig();
    const res = await $fetch('/api/auth/existinguser', {
        method: 'POST',
        body: { email },

    });
    return res;
};

export const updateCompanySession = async (params: {
  id?: string
  cleanup?: boolean
  cleanupCode?: string
  name?: string | null
  purchaseExpenseCategoryId?: string
  logo?: string
  description?: string
  thankYouNote?: string
  refundPolicy?: string
  returnPolicy?: string
  companyPhone?: string
  commissionRate?: number
  image?: string | null
  email?: string
  printerLabelSize?: string
  code?: string
  storeUniqueName?: string
  isTaxIncluded?: boolean
  isAiImage?: boolean
  deliveryType?: string[]
  deliveryMode?: string[]
  deliveryRadius?: number
  deliveryDiscount?: number
  codCharge?: number
  isCostIncluded?: boolean
  isUserTrackIncluded?: boolean
  companyId?: string
  companyType?: string
  companyName?: string
  pipelineId?: string
  role?: string
  pointsValue?: number
  currency?: string
  type?: string
  address?: Record<string, any>
  openTime?: string
  closeTime?: string
  gstin?: string
  accHolderName?: string
  ifsc?: string
  accountNo?: string
  bankName?: string
  upiId?: string
  openingCashDate?: string | null
  openingBankDate?: string | null
  plan?: string
  productInputs?: Record<string, any>
  variantInputs?: Record<string, any>
}) => {
  try {
    await $fetch('/api/auth/session', {
      method: 'PUT',
      body: params,
    });
    await useAuth().updateSession();
  } catch(err) {
    console.log(err)
  }
};


export const updateStoreUniqueName = async (storeUniqueName: string) => {
    await $fetch('/api/auth/changeStoreUniqueName', {
        method: 'PUT',
        body: { storeUniqueName },

    });
    await useAuth().updateSession();
};
export const updateStorePhone = async (companyPhone: string) => {
    await $fetch('/api/auth/changeStorePhone', {
        method: 'PUT',
        body: { companyPhone },

    });
    await useAuth().updateSession();
};

export const updateStoreNote = async (description: string, thankYouNote: string, refundPolicy: string, returnPolicy: string) => {
    await $fetch('/api/auth/changeNotes', {
        method: 'PUT',
        body: { description, thankYouNote, refundPolicy, returnPolicy },

    });
    await useAuth().updateSession();
};

export const updateIsTaxIncluded = async (isTaxIncluded: boolean) => {
    await $fetch('/api/auth/changeIncludeTax', {
        method: 'PUT',
        body: { isTaxIncluded },

    });
    await useAuth().updateSession();
};

export const updateIsUserTrackIncluded = async (isUserTrackIncluded: boolean) => {
    await $fetch('/api/auth/changeIncludeUserTrack', {
        method: 'PUT',
        body: { isUserTrackIncluded },

    });
    await useAuth().updateSession();
};

export const updateIsCostIncluded = async (isCostIncluded: boolean) => {
    await $fetch('/api/auth/changeIncludeCost', {
        method: 'PUT',
        body: { isCostIncluded },

    });
    await useAuth().updateSession();
};

export const updateSession = async (productinputData: any, variantinputData: any) => {
    await $fetch('/api/auth/changeInputs', {
        method: 'PUT',
        body: { productinputData, variantinputData },

    });
    await useAuth().updateSession();
    console.log('Session updated');
};

export const updateProfileDetails = async (name: string | null, email: string | null, image: string | null) => {
    await $fetch('/api/auth/changeprofiledetails', {
        method: 'PUT',
        body: { name, email, image },

    });
    await useAuth().updateSession();
    console.log('Session updated');
};

export const updatePointsValue = async (pointsValue: number) => {
    await $fetch('/api/auth/changePointsValue', {
        method: 'PUT',
        body: { pointsValue },

    });
    await useAuth().updateSession();
};
export const updateTimeValue = async (openTime: string, closeTime:string) => {
    await $fetch('/api/auth/changeTiming', {
        method: 'PUT',
        body: { openTime,closeTime },

    });
    await useAuth().updateSession();
};

export const updateCategoryValue = async (category: string[]) => {
    await $fetch('/api/auth/changeCategory', {
        method: 'PUT',
        body: { category },

    });
    await useAuth().updateSession();
};

export const updateAddress = async (addstate: any) => {
    await $fetch('/api/auth/changeAddress', {
        method: 'PUT',
        body: { addstate },

    });
    await useAuth().updateSession();
};

export const updateAccountDetails = async (accountDetails: {
    accHolderName?: string;
    ifsc?: string;
    accountNo?: string;
    bankName?: string;
    gstin?: string;
    upiId?: string;
}) => {
    await $fetch('/api/auth/changeAccountDetails', {
        method: 'PUT',
        body: accountDetails,
    });
    await useAuth().updateSession();
};

export const updateDeliveryConfig = async (deliveryConfig: any) => {
    await $fetch('/api/auth/changeDeliveryConfig', {
        method: 'PUT',
        body: deliveryConfig,
    });
    await useAuth().updateSession();
};

export const updateLogo = async (logo: string) => {
    await $fetch('/api/auth/changeLogo', {
        method: 'PUT',
        body: { logo },
    });
    await useAuth().updateSession();
};

export const updateDeliveryType = async (deliveryType: string[]) => {
    await $fetch('/api/auth/changeDeliveryType', {
        method: 'PUT',
        body: { deliveryType },
    });
    await useAuth().updateSession();
};

export const updateIsAiImage = async (isAiImage: boolean) => {
    await $fetch('/api/auth/changeisaiimage', {
        method: 'PUT',
        body: { isAiImage },
    });
    await useAuth().updateSession();
};


export const updatePrinterLabelSize = async (printerLabelSize: string) => {
    const config = useRuntimeConfig();
    await $fetch('/api/auth/changePrinterLabelSize', {
        method: 'PUT',
        body: { printerLabelSize },
    });
    await useAuth().updateSession();
}



export const updateOpeningBalance = async (openingBalance: {
    cash?: number;
    bank?: number;
    openingCashDate?: string | null;
    openingBankDate?: string | null;
}) => {
    const config = useRuntimeConfig();
    await $fetch('/api/auth/changeOpeningBalance', {
        method: 'PUT',
        body: { openingBalance },
    });
    await useAuth().updateSession();
};

export const updatePrefixes = async (prefixes: {
    billPrefix: string;
    expensePrefix: string;
    distributorPrefix: string;
    distributorPaymentPrefix: string;
    distributorCreditPrefix: string;
    clientPrefix: string;
    userPrefix: string;
    accountPrefix: string;
}) => {
    await $fetch('/api/auth/changePrefixes', {
        method: 'PUT',
        body: prefixes,
    });
    await useAuth().updateSession();
};

export const startNewYear = async (closingDate: string) => {
    await $fetch('/api/auth/startNewYear', {
        method: 'PUT',
        body: { closingDate },
    });
    await useAuth().updateSession();
};
