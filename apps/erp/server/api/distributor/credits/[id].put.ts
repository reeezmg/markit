import { defineEventHandler } from 'h3';
import { writeDistributorCredit } from '../../../features/distributor/shared/distributor-credit-write';
export default defineEventHandler(writeDistributorCredit);
