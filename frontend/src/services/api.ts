import axios from "axios";
export const backendApi=axios.create({baseURL:process.env.NEXT_PUBLIC_BACKEND_URL||"/api",timeout:120000,withCredentials:true});
export function errorMessage(error:unknown):string {
 return axios.isAxiosError<{message?:string}>(error)?error.response?.data?.message||"Service unavailable. Please try again.":"Request failed. Please try again.";
}
