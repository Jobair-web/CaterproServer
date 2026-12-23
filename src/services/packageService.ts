import { Booking } from "../models/Booking";
import { Package, type IPackage } from "../models/Package";

/**
 * Delete rule: a package with existing bookings is soft-archived
 * (history/snapshots stay valid); without bookings it is hard-deleted.
 */
export async function deletePackage(pkg: IPackage): Promise<"archived" | "deleted"> {
  const bookingCount = await Booking.countDocuments({ packageId: pkg._id });
  if (bookingCount > 0) {
    pkg.isArchived = true;
    pkg.isPublished = false;
    pkg.isAvailable = false;
    await pkg.save();
    return "archived";
  }
  await Package.findByIdAndDelete(pkg._id);
  return "deleted";
}
