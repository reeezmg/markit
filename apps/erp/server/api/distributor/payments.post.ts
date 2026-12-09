import { defineEventHandler } from 'h3';
import { saveDistributorPayment } from '../../features/distributor/shared/distributor-payment-save';

export default defineEventHandler(event => saveDistributorPayment(event));
