import { rentalRoute } from '../../features/rental-route'
import { saveRentalPreferences } from '../../features/rental-preferences'
import { rentalPreferenceAccess } from '../../../utils/rental-permissions'

export default rentalRoute(true, saveRentalPreferences, rentalPreferenceAccess)
