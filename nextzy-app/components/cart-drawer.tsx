"use client";
import * as Dialog from "@radix-ui/react-dialog";
import {useCallback,useEffect,useMemo,useState} from "react";
import {ShoppingBag,X,ArrowUpRight} from "lucide-react";
import {useLocaleMoney} from "@/lib/use-locale";

type CartLine={key:string;id:string;name:string;size:string;price:number;qty:number};
