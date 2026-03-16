export const ProfileSkeleton = () => (
  <div className="animate-pulse w-full">
    <div className="h-24 bg-gray-200 w-full relative">
      <div className="absolute -bottom-8 left-6 w-16 h-16 bg-gray-300 rounded-full border-4 border-white"></div>
    </div>
    <div className="pt-10 px-6 pb-6 space-y-4">
      <div className="h-6 bg-gray-200 rounded w-3/4"></div>
      <div className="h-4 bg-gray-200 rounded w-1/2"></div>
      <div className="h-20 bg-gray-100 rounded-xl w-full"></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="h-16 bg-gray-100 rounded-xl"></div>
        <div className="h-16 bg-gray-100 rounded-xl"></div>
      </div>
    </div>
  </div>
);
